// One thing to try next, from the measurement and from how the last move went. Where the
// walls are comes from a drawing of the room when there is one; without it the text says what
// to measure with a tape. Claude AI, 2026-12-20.
import { shallowRef } from "vue";
import type { Comparison } from "./verdict";
import type { Try } from "./tries";

/** What a drawing of the room can say about where the speaker stands. */
export interface PlacementFacts {
  /** from the front of the speaker to the wall behind it, cm */
  behindCm?: number;
  /** from the middle of the speaker to the nearest side wall, cm */
  sideCm?: number;
}
/** Null when nothing is drawn for this speaker. */
export type PlacementSource = (playerId: string) => PlacementFacts | null;

const source = shallowRef<PlacementSource>(() => null);
/** For whatever knows the room. It may come late: the suggestion follows. */
export const setPlacementSource = (next: PlacementSource) => {
  source.value = next;
};
export const placementOf = (playerId: string): PlacementFacts => {
  try {
    return source.value(playerId) ?? {};
  } catch {
    return {};
  }
};

export type SuggestionKind =
  // after a move
  | "more"
  | "back"
  | "enough"
  | "enough_unsure"
  // from the curve
  | "behind"
  | "behind_boomy"
  | "behind_maybe"
  | "side"
  | "elsewhere"
  | "boomy"
  | "weak"
  | "even";
export interface Suggestion {
  kind: SuggestionKind;
  /** for the text: Hz, cm, the number of a try */
  args: number[];
}

const SPEED_CM = 34_300;
const DIP_DB = -6;
/** Outside it the wall would be impractically far off, or the dip has another cause. */
const WALL_RANGE: [number, number] = [55, 250];
const WALL_MATCH = 0.2;
const BOOMY_LEVEL_DB = 3;
const BOOMY_PEAK_DB = 7;
const WEAK_LEVEL_DB = -4;
const ENOUGH_PLACES = 6;

/** How far a wall is when the sound from it cancels this note: a quarter of a wave. */
export const wallDistance = (hz: number) => SPEED_CM / (4 * hz);

const near = (cm: number | undefined, wanted: number) =>
  cm !== undefined && Math.abs(cm - wanted) / wanted <= WALL_MATCH;
const tens = (cm: number) => Math.round(cm / 10) * 10;

function fromCurve(c: Comparison, at: Try, facts: PlacementFacts): Suggestion {
  const { dip, peak, level } = c.figures[at.id];
  const boomy = level >= BOOMY_LEVEL_DB;
  const hz = Math.round(dip.freq);
  if (
    dip.db <= DIP_DB &&
    dip.freq >= WALL_RANGE[0] &&
    dip.freq <= WALL_RANGE[1]
  ) {
    const wall = wallDistance(dip.freq);
    if (near(facts.behindCm, wall))
      return {
        kind: boomy ? "behind_boomy" : "behind",
        args: [hz, tens(facts.behindCm!)],
      };
    if (near(facts.sideCm, wall))
      return { kind: "side", args: [hz, tens(facts.sideCm!)] };
    return facts.behindCm === undefined
      ? { kind: "behind_maybe", args: [hz, tens(wall)] }
      : { kind: "elsewhere", args: [hz] };
  }
  if (boomy || peak.db >= BOOMY_PEAK_DB)
    return { kind: "boomy", args: [Math.round(peak.freq)] };
  if (level <= WEAK_LEVEL_DB) return { kind: "weak", args: [] };
  return { kind: "even", args: [] };
}

/** What to try next with the speaker standing as in `now`. Null without a try. */
export function suggest(
  c: Comparison | null,
  tries: Try[],
  facts: PlacementFacts = {},
  now = tries.at(-1),
): Suggestion | null {
  if (!c || !now || c.noisy.includes(now)) return null;
  // the place before this one, however many times it was measured
  const earlier = tries
    .slice(0, tries.indexOf(now))
    .filter((t) => !c.noisy.includes(t));
  const before = earlier.filter((t) => t.place !== now.place).at(-1);
  if (before) {
    const atBest = c.best.place === now.place;
    const places = new Set(tries.map((t) => t.place));
    if (!atBest && places.size >= ENOUGH_PLACES)
      return c.verdict === "unsure"
        ? { kind: "enough_unsure", args: [] }
        : { kind: "enough", args: [c.best.n] };
    const change = c.figures[before.id].score - c.figures[now.id].score;
    // back from a second way that was no better: further that way is the first one again
    const turnedBack =
      places.size > 2 && earlier.some((t) => t.place === now.place);
    if (atBest && change > c.margin && !turnedBack)
      return { kind: "more", args: [] };
    if (change < -c.margin) return { kind: "back", args: [c.best.n] };
  }
  return fromCurve(c, now, facts);
}
