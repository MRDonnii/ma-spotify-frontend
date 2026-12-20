// The speaker as the guide uses it: an entry of the catalogue, or the user's own with the
// general advice for its type; and which number counts for a distance, with where it comes
// from. Claude AI, 2026-12-20.
import {
  generalFor,
  modelName,
  speakerById,
  type CatalogueSpeaker,
  type CmRange,
  type Confidence,
  type SpeakerType,
} from "./catalogue";

/** The user's own speaker; only the type is needed. Centimetres. */
export interface OwnSpeaker {
  name: string;
  type: SpeakerType;
  width?: number;
  depth?: number;
  height?: number;
  lowestHz?: number;
}
export type SpeakerChoice = { id: string } | { own: OwnSpeaker };

interface TypeRule {
  /** seen from above, cm; for the drawing when the size is not known */
  width: number;
  depth: number;
  /** how wide it is drawn to play, degrees, when no source gives it */
  spread: number;
  /** it plays backwards as well */
  backwards?: boolean;
  /** the distance to the seat as a share of the distance between the speakers */
  seat?: { min: number; ideal: number; max: number };
}
const RULES: Record<SpeakerType, TypeRule> = {
  floorstander: {
    width: 22,
    depth: 35,
    spread: 90,
    seat: { min: 0.95, ideal: 1.1, max: 1.7 },
  },
  "large-floorstander": {
    width: 38,
    depth: 50,
    spread: 90,
    seat: { min: 1, ideal: 1.2, max: 1.8 },
  },
  bookshelf: {
    width: 20,
    depth: 28,
    spread: 100,
    seat: { min: 0.9, ideal: 1, max: 1.6 },
  },
  dipole: {
    width: 30,
    depth: 35,
    spread: 60,
    backwards: true,
    seat: { min: 1.02, ideal: 1.2, max: 1.8 },
  },
  "open-baffle": {
    width: 50,
    depth: 30,
    spread: 90,
    backwards: true,
    seat: { min: 0.95, ideal: 1.1, max: 1.8 },
  },
  "all-in-one": {
    width: 36,
    depth: 15,
    spread: 120,
    seat: { min: 0.9, ideal: 1.1, max: 1.8 },
  },
  smart: {
    width: 12,
    depth: 12,
    spread: 360,
    seat: { min: 0.9, ideal: 1.1, max: 1.8 },
  },
  display: { width: 18, depth: 8, spread: 120 },
  soundbar: { width: 95, depth: 10, spread: 140 },
};

/** Two speakers that nobody gives a distance for: a rule of thumb. */
const BETWEEN: CmRange = { min: 150, ideal: 220, max: 350 };
/** How far from a side wall a speaker stays clear of the corner: a rule of thumb. */
const CLEAR_OF_CORNER: CmRange = { min: 50, ideal: null, max: null };
/** Heights of a speaker on furniture, cm: rules of thumb. */
const ON_A_TABLE: CmRange = { min: 60, ideal: null, max: 130 };
const UNDER_A_TV: CmRange = { min: 30, ideal: null, max: 110 };

/** Types where turning the speaker matters. */
const TURNED: SpeakerType[] = [
  "floorstander",
  "large-floorstander",
  "bookshelf",
  "dipole",
  "open-baffle",
];
/** Types that make no sense two and two. */
const ALONE: SpeakerType[] = ["soundbar", "display"];

export interface Speaker {
  entry: CatalogueSpeaker;
  type: SpeakerType;
  /** the user's own, so only general advice */
  own: boolean;
  ownName: string;
  width: number;
  depth: number;
  spread: number;
  /** the spread is a figure from a source, not only typical for the type */
  spreadKnown: boolean;
  backwards: boolean;
  lowestHz: number | null;
  lowestFrom: Confidence | "user";
  /** two are used */
  pair: boolean;
  /** the user may choose between one and two */
  canPair: boolean;
  turns: boolean;
  seatRule?: TypeRule["seat"];
}

export function resolveSpeaker(
  choice: SpeakerChoice | null,
  asPair = false,
): Speaker | null {
  if (!choice) return null;
  const own = "own" in choice ? choice.own : null;
  const entry =
    "own" in choice ? generalFor(choice.own.type) : speakerById(choice.id);
  if (!entry) return null;
  const type = own?.type ?? entry.type;
  const rule = RULES[type];
  const canPair = !entry.pair && !ALONE.includes(type);
  return {
    entry,
    type,
    own: !!own,
    ownName: own?.name ?? "",
    width: own?.width ?? entry.sizeCm?.width ?? rule.width,
    depth: own?.depth ?? entry.sizeCm?.depth ?? rule.depth,
    spread: entry.sound.spreadDeg ?? rule.spread,
    spreadKnown: entry.sound.spreadDeg !== null,
    backwards: !!rule.backwards,
    lowestHz: own ? (own.lowestHz ?? null) : entry.sound.lowestUsefulHz,
    lowestFrom: own
      ? "user"
      : (entry.fieldConfidence.lowestUsefulHz ?? entry.confidence),
    pair: entry.pair || (canPair && asPair),
    canPair,
    turns: TURNED.includes(type),
    seatRule: rule.seat,
  };
}

export const speakerTitle = (s: Speaker, danish: boolean): string =>
  s.ownName ||
  [s.entry.brand, modelName(s.entry, danish)].filter(Boolean).join(" ");

export interface Advice {
  range: CmRange | null;
  from: Confidence;
  /** the speaker is a known one, but its maker gives no number for this */
  noMakerNumber: boolean;
}

/** The number that counts for a distance: the speaker's own, else its type's. */
export function adviceFor(
  s: Speaker,
  field: "rearWallCm" | "sideWallCm" | "betweenSpeakersCm",
): Advice {
  const own = s.entry.placement[field];
  const from = own
    ? (s.entry.fieldConfidence[field] ?? s.entry.confidence)
    : "general";
  const range =
    own ??
    generalFor(s.type).placement[field] ??
    (field === "sideWallCm" && !s.turns ? CLEAR_OF_CORNER : null) ??
    (field === "betweenSpeakersCm" ? BETWEEN : null);
  return { range, from, noMakerNumber: !s.entry.general && from !== "maker" };
}

/** How far away to sit, given how far apart the speakers are. */
export function seatAdvice(s: Speaker, between: number): Advice {
  const cm = s.entry.placement.listeningCm;
  const from = s.entry.fieldConfidence.listening ?? "general";
  const noMakerNumber = !s.entry.general && from !== "maker";
  if (!s.pair)
    return { range: s.type === "soundbar" ? cm : null, from, noMakerNumber };
  const rule = s.seatRule;
  // a maker's own distance stands alone
  if (!rule || (cm && from === "maker"))
    return { range: cm, from, noMakerNumber };
  const min = Math.max(Math.round(between * rule.min), cm?.min ?? 0);
  // a maker who only says "farther than they are from each other" gives no more than that
  if (from === "maker")
    return { range: { min, ideal: null, max: null }, from, noMakerNumber };
  const ideal = Math.max(Math.round(between * rule.ideal), min);
  const max = Math.max(Math.round(between * rule.max), ideal);
  return { range: { min, ideal, max }, from, noMakerNumber };
}

/** Where to sit when there is a choice. */
export function seatGoal(s: Speaker, between: number): CmRange | null {
  const { range } = seatAdvice(s, between);
  if (!range || range.ideal !== null || !s.seatRule) return range;
  const ideal = Math.max(Math.round(between * s.seatRule.ideal), range.min);
  return { ...range, ideal: Math.min(ideal, range.max ?? Infinity) };
}

export const heightAdvice = (s: Speaker): CmRange =>
  s.type === "soundbar" ? UNDER_A_TV : ON_A_TABLE;

/** How far in to turn a speaker, degrees, when the seat is `toSeat` degrees in from straight
 *  ahead. With the torch check it follows from the curved panel: the light comes back from
 *  where the panel faces you, and that is to be the inner third. */
export function toeAdvice(s: Speaker, toSeat: number): CmRange | null {
  if (!s.turns || !s.pair) return null;
  const a = Math.max(0, toSeat);
  const degrees = (min: number, ideal: number, max: number): CmRange => ({
    min: Math.max(0, Math.round(min)),
    ideal: Math.max(0, Math.round(ideal)),
    max: Math.max(2, Math.round(max)),
  });
  if (s.entry.placement.torchCheck)
    return degrees(a - s.spread / 2, a - s.spread / 3, a - s.spread / 6);
  switch (s.type) {
    case "bookshelf":
      return degrees(a * 0.7, a, a * 1.15);
    case "dipole":
    case "open-baffle":
      return degrees(a * 0.25, a * 0.6, a * 1.05);
    default:
      return degrees(a * 0.35, a * 0.7, a * 1.05);
  }
}
