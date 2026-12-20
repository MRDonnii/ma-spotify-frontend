// Comparing stored measurements: where they agree, where they differ, and what that usually
// means. Claude AI, 2026-12-20.
import { normalise, RESPONSE_FREQS } from "./analysis";

export const COMPARE_BANDS = {
  bass: [40, 300],
  mid: [300, 3000],
  treble: [3000, 12000],
} as const satisfies Record<string, readonly [number, number]>;
export type CompareBand = keyof typeof COMPARE_BANDS;
export type Agreement = "same" | "close" | "differ";

const SAME_DB = 2;
const CLOSE_DB = 4;

export interface BandComparison {
  band: CompareBand;
  agreement: Agreement;
  /** typical difference between the two least alike, dB */
  typicalDb: number;
  /** where they differ most */
  worst: { freq: number; db: number };
}

/** The measurements at the same level (0 dB over 200 Hz–2 kHz). */
export const levelled = (curves: number[][], freqs = RESPONSE_FREQS) =>
  curves.map((c) => normalise(c, freqs));

export function compareCurves(
  curves: number[][],
  freqs: number[] = RESPONSE_FREQS,
): BandComparison[] {
  const level = levelled(curves, freqs);
  return (Object.keys(COMPARE_BANDS) as CompareBand[]).map((band) => {
    const [lo, hi] = COMPARE_BANDS[band];
    const idx = freqs
      .map((f, i) => (f >= lo && f <= hi ? i : -1))
      .filter((i) => i >= 0);
    let typicalDb = 0;
    for (let a = 0; a < level.length; a++)
      for (let b = a + 1; b < level.length; b++)
        typicalDb = Math.max(
          typicalDb,
          Math.sqrt(
            idx.reduce((s, i) => s + (level[a][i] - level[b][i]) ** 2, 0) /
              idx.length,
          ),
        );
    let worst = { freq: freqs[idx[0]], db: 0 };
    for (const i of idx) {
      const at = level.map((c) => c[i]);
      const db = Math.max(...at) - Math.min(...at);
      if (db > worst.db) worst = { freq: freqs[i], db };
    }
    return {
      band,
      typicalDb,
      worst,
      agreement:
        typicalDb <= SAME_DB
          ? "same"
          : typicalDb <= CLOSE_DB
            ? "close"
            : "differ",
    };
  });
}

/** How many percent the evenness of the bass must change before it means anything: measured
 *  again in other spots of the same seat it differs by itself, the less the more places. */
export const noticeablePercent = (places: number) =>
  places < 3 ? 25 : places < 9 ? 15 : 10;

/** What a comparison usually means (an i18n key), or null when there is nothing to say. */
export type Conclusion = "agree" | "mic" | "spot" | "rooms" | null;

export function conclusion(
  bands: BandComparison[],
  sameSpeaker: boolean,
): Conclusion {
  const differs = (band: CompareBand) =>
    bands.find((b) => b.band === band)?.agreement === "differ";
  if (sameSpeaker) {
    if (differs("bass")) return "spot";
    return differs("mid") || differs("treble") ? "mic" : "agree";
  }
  return differs("bass") && !differs("treble") ? "rooms" : null;
}
