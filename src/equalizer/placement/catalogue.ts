// The speakers the guide knows, from speakers.json. A new speaker is one more entry there and
// nothing else: catalogue.test.ts checks it. An entry without a number (null) says so in the
// guide, and the general advice for its type is used instead. Claude AI, 2026-12-20.
import raw from "./speakers.json";

export const SPEAKER_TYPES = [
  "floorstander",
  "large-floorstander",
  "bookshelf",
  "dipole",
  "open-baffle",
  "all-in-one",
  "smart",
  "display",
  "soundbar",
] as const;
export type SpeakerType = (typeof SPEAKER_TYPES)[number];

export const CONFIDENCES = ["maker", "measured", "general"] as const;
/** Where a number comes from: the maker, a measurement, or a rule of thumb. */
export type Confidence = (typeof CONFIDENCES)[number];

/** What a step is about, so the drawing can point at it. */
export const STEP_FOCUSES = [
  "walls",
  "rear",
  "side",
  "between",
  "seat",
  "toe",
  "level",
  "corner",
  "around",
  "free",
  "surface",
  "height",
  "baffle",
  "bass",
] as const;
export type StepFocus = (typeof STEP_FOCUSES)[number];

export interface LocalText {
  en: string;
  da: string;
}

/** Centimetres. `ideal` and `max` are null when the source gives none. */
export interface CmRange {
  min: number;
  ideal: number | null;
  max: number | null;
}

export interface SpeakerStep extends LocalText {
  focus: StepFocus;
}

export interface SpeakerSource {
  id: string;
  title: string;
  url: string | null;
  what: string;
}

export interface CatalogueSpeaker {
  id: string;
  /** null for the general entries, one per type */
  brand: string | null;
  model: string | LocalText;
  type: SpeakerType;
  /** always used two and two */
  pair: boolean;
  general: boolean;
  years: string | null;
  match: { models: string[]; note: LocalText | null };
  /** seen from above; for the drawing */
  sizeCm: { width: number; depth: number } | null;
  sound: {
    lowestUsefulHz: number | null;
    responseHz: [number, number] | null;
    tolerance: string | null;
    crossoverHz: number | null;
    port: "rear" | "front" | "down" | "none" | null;
    dispersion: LocalText;
    /** how wide it plays, degrees from edge to edge; null when nobody gives a figure */
    spreadDeg: number | null;
    knownTraits: string[];
    baffleNote?: {
      rule: string;
      factor: number;
      example: string;
      source: string;
      confidence: Confidence;
    };
  };
  placement: {
    rearWallCm: CmRange | null;
    sideWallCm: CmRange | null;
    betweenSpeakersCm: CmRange | null;
    /** distance from the seat to a speaker, as a number */
    listeningCm: CmRange | null;
    listeningDistance: LocalText | null;
    toeIn: LocalText | null;
    /** the maker's check with a torch held under the chin */
    torchCheck: boolean;
    height: LocalText | null;
    corner: "avoid" | "ok" | "good";
    orientation: LocalText | null;
    surface: LocalText | null;
    behindSpeaker: LocalText | null;
    roomTreatment: LocalText | null;
  };
  steps: SpeakerStep[];
  mistakes: LocalText[];
  eqAdvice: LocalText[];
  confidence: Confidence;
  fieldConfidence: Partial<Record<string, Confidence>>;
  sources: SpeakerSource[];
}

export const CATALOGUE = raw as unknown as CatalogueSpeaker[];

export const speakerById = (id: string): CatalogueSpeaker | undefined =>
  CATALOGUE.find((e) => e.id === id);

const GENERAL_FOR: Record<SpeakerType, string> = {
  floorstander: "general-floorstander",
  "large-floorstander": "general-large-floorstander",
  bookshelf: "general-bookshelf",
  dipole: "general-dipole",
  "open-baffle": "general-open-baffle",
  "all-in-one": "general-small-smart",
  smart: "general-small-smart",
  display: "general-small-smart",
  soundbar: "general-soundbar",
};
/** The general advice for a type. */
export const generalFor = (type: SpeakerType): CatalogueSpeaker =>
  speakerById(GENERAL_FOR[type])!;

const plain = (text: string) =>
  text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
export const modelName = (e: CatalogueSpeaker, danish: boolean): string =>
  typeof e.model === "string" ? e.model : danish ? e.model.da : e.model.en;

/** The speaker a player says it is. Only a full match counts: "Google Home" is not
 *  "Google Home Mini". Null for a streamer or an amplifier, whose model is its own. */
export function matchModel(
  model: string | null | undefined,
  manufacturer?: string | null,
): CatalogueSpeaker | null {
  const reported = plain(model ?? "");
  if (!reported) return null;
  const names = [reported, plain(`${manufacturer ?? ""}${model}`)];
  return (
    CATALOGUE.find((e) =>
      e.match.models.some((m) => names.includes(plain(m))),
    ) ?? null
  );
}

/** The speakers whose brand, name or type has every word in it. General entries are apart. */
export function searchSpeakers(
  query: string,
  typeName: (type: SpeakerType) => string,
): CatalogueSpeaker[] {
  const words = query.split(/\s+/).map(plain).filter(Boolean);
  return CATALOGUE.filter((e) => {
    if (e.general) return false;
    const text = plain(
      [e.brand, modelName(e, true), typeName(e.type), ...e.match.models].join(
        " ",
      ),
    );
    return words.every((w) => text.includes(w));
  });
}
