// Did the correction work? A measurement with the correction on against the one before it:
// one number for how much more even the bass became. Claude AI, 2026-12-20.
import { RESPONSE_FREQS } from "./analysis";
import { lowerLimit } from "./autofit";

export const BASS_TOP_HZ = 300;
const MIN_POINTS = 12;

/** How much a curve swings around its own straight line between two frequencies (dB RMS). The
 *  line is taken out, so a deliberate tilt or bass lift does not count as uneven. */
export function unevenness(
  db: number[],
  lo: number,
  hi: number,
  freqs: number[] = RESPONSE_FREQS,
): number | null {
  const pts = freqs
    .map((f, i) => [Math.log2(f), db[i], f] as const)
    .filter(([, , f]) => f >= lo && f <= hi);
  if (pts.length < MIN_POINTS) return null;
  const mx = pts.reduce((s, p) => s + p[0], 0) / pts.length;
  const my = pts.reduce((s, p) => s + p[1], 0) / pts.length;
  const sxx = pts.reduce((s, p) => s + (p[0] - mx) ** 2, 0);
  const slope = pts.reduce((s, p) => s + (p[0] - mx) * (p[1] - my), 0) / sxx;
  return Math.sqrt(
    pts.reduce((s, p) => s + (p[1] - my - slope * (p[0] - mx)) ** 2, 0) /
      pts.length,
  );
}

export interface CheckScore {
  /** unevenness of the bass before and with the correction, dB */
  before: number;
  after: number;
  /** how much more even it became, percent (negative: less even) */
  percent: number;
  /** the range that was judged, Hz */
  lo: number;
  hi: number;
}

/** null when the speaker plays too little bass to judge. */
export function checkScore(
  before: number[],
  after: number[],
  freqs: number[] = RESPONSE_FREQS,
  /** below this the measurement held only noise, Hz */
  heardFrom = 0,
): CheckScore | null {
  const lo = lowerLimit(before, freqs, heardFrom) * Math.SQRT2;
  const a = unevenness(before, lo, BASS_TOP_HZ, freqs);
  const b = unevenness(after, lo, BASS_TOP_HZ, freqs);
  if (a === null || b === null || a < 0.1) return null;
  return {
    before: a,
    after: b,
    percent: Math.round((1 - b / a) * 100),
    lo,
    hi: BASS_TOP_HZ,
  };
}

/** A curve moved to the level of another (median difference over 300 Hz–3 kHz): the volume
 *  may have been another one, and a few peaks must not decide. */
export function atLevelOf(
  db: number[],
  reference: number[],
  freqs: number[] = RESPONSE_FREQS,
): number[] {
  const diffs = db
    .map((v, i) => reference[i] - v)
    .filter((_, i) => freqs[i] >= 300 && freqs[i] <= 3000)
    .sort((x, y) => x - y);
  const shift = diffs[Math.floor(diffs.length / 2)] ?? 0;
  return db.map((v) => v + shift);
}
