// A taste in sound: bass, treble, and warm against clear, as broad bands that can be heard as
// a tone and not as a correction. Pure data and the bands it plays. Claude AI, 2026-12-20.
import { newBand, type EqBand, type EqTaste } from "../model";

export const AXES = ["bass", "treble", "warmth"] as const;
export type TasteAxis = (typeof AXES)[number];

/** How far a taste may go to either side, dB. */
export const TASTE_MAX: Record<TasteAxis, number> = {
  bass: 6,
  treble: 6,
  warmth: 3,
};
export const FLAT_TASTE: EqTaste = { bass: 0, treble: 0, warmth: 0 };

const BASS_HZ = 110;
const TREBLE_HZ = 5500;
const WARM_HZ = 250;
const CLEAR_HZ = 3200;
const SHELF_Q = 0.7;
const MID_Q = 0.7;
/** Below this every speaker that plays at all is only asked for a little. */
const GUARD_FROM_HZ = 25;

/** The bands of a taste. Where the speaker plays no bass of its own nothing is lifted: a second
 *  shelf takes the lift back further down (as for the room's bass and treble). */
export function tasteBands(taste?: EqTaste): EqBand[] {
  if (!taste) return [];
  const band = (freq: number, type: "LSC" | "HSC" | "PK", gain: number) => ({
    ...newBand(Math.round(freq), type),
    gain,
    q: type === "PK" ? MID_Q : SHELF_Q,
  });
  const out: EqBand[] = [];
  if (taste.bass) {
    const guard = taste.bass > 0 && taste.limit ? taste.limit : 0;
    out.push(band(Math.max(BASS_HZ, guard * 1.6), "LSC", taste.bass));
    if (guard > GUARD_FROM_HZ) out.push(band(guard * 0.7, "LSC", -taste.bass));
  }
  if (taste.warmth) {
    out.push(band(WARM_HZ, "PK", taste.warmth));
    out.push(band(CLEAR_HZ, "PK", -taste.warmth));
  }
  if (taste.treble) out.push(band(TREBLE_HZ, "HSC", taste.treble));
  return out;
}

export const isFlat = (taste?: EqTaste | null) =>
  !taste || AXES.every((a) => !taste[a]);
export const sameTaste = (a?: EqTaste | null, b?: EqTaste | null) =>
  AXES.every((axis) => (a?.[axis] ?? 0) === (b?.[axis] ?? 0));

/** A taste as it was stored, or nothing when there is none in it. */
export function cleanTaste(raw: unknown): EqTaste | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const source = raw as Record<string, unknown>;
  const value = (axis: TasteAxis) => {
    const v = Number(source[axis]);
    const max = TASTE_MAX[axis];
    return Number.isFinite(v) ? Math.max(-max, Math.min(max, v)) : 0;
  };
  const limit = Number(source.limit);
  const taste: EqTaste = {
    bass: value("bass"),
    treble: value("treble"),
    warmth: value("warmth"),
    ...(limit > 0 ? { limit } : {}),
  };
  return isFlat(taste) ? undefined : taste;
}

// ---------- in words ----------
export type TasteWord =
  | "bass_more"
  | "bass_less"
  | "treble_more"
  | "treble_less"
  | "warmer"
  | "clearer";
export type TasteAmount = "touch" | "little" | "more";
const WORDS: Record<TasteAxis, [TasteWord, TasteWord]> = {
  bass: ["bass_more", "bass_less"],
  treble: ["treble_more", "treble_less"],
  warmth: ["warmer", "clearer"],
};
/** Shares of the most a taste can be. */
const A_TOUCH = 0.1;
const A_LITTLE = 0.35;
const MORE = 0.65;

/** What a taste is in words, the strongest first. */
export function tasteWords(
  taste: EqTaste,
): { word: TasteWord; amount: TasteAmount }[] {
  return AXES.map((axis) => ({ axis, share: taste[axis] / TASTE_MAX[axis] }))
    .filter(({ share }) => Math.abs(share) >= A_TOUCH)
    .sort((a, b) => Math.abs(b.share) - Math.abs(a.share))
    .map(({ axis, share }) => {
      const size = Math.abs(share);
      return {
        word: WORDS[axis][share > 0 ? 0 : 1],
        amount: size >= MORE ? "more" : size >= A_LITTLE ? "little" : "touch",
      };
    });
}
