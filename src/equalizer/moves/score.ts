// What a placement does to the bass, and which of several is best. A correction can take the
// peaks down afterwards but cannot fill a deep dip, so dips count in full and peaks half.
// Claude AI, 2026-12-20.
import { RESPONSE_FREQS } from "../measure/analysis";
import { targetCurve } from "../measure/autofit";

const TOP_HZ = 300;
const LOWEST_HZ = 30;
/** a small speaker is still judged over an octave */
const HIGHEST_START_HZ = TOP_HZ / 2;
const SMOOTH_OCTAVES = 1 / 12;
const PEAK_WEIGHT = 0.5;
/** Bass this far under the rest is made up for by a correction; what is missing beyond it is not. */
const WEAK_FROM_DB = 2;
const WEAK_WEIGHT = 0.5;

export interface Extreme {
  freq: number;
  db: number;
}
export interface BassFigures {
  /** typical distance from an even bass, dB */
  uneven: number;
  peak: Extreme;
  dip: Extreme;
  /** the bass against the rest of the sound, dB; 0 is as it should be */
  level: number;
  /** lower is better */
  score: number;
}
export interface Curve {
  /** dB on RESPONSE_FREQS, 200 Hz-2 kHz around 0 */
  db: number[];
  trusted?: [number, number];
}

const mean = (v: number[]) =>
  v.reduce((s, x) => s + x, 0) / Math.max(v.length, 1);

const MID_HZ = [100, 1000];
const PLAYS_WITHIN_DB = 6;
const REACH_WIDTH = Math.SQRT2;
/** How deep the speaker plays here: the lowest note with most of the half octave above it at
 *  strength, so that a hole in the bass is not taken for the end of it. */
export function reach(db: number[], freqs: number[] = RESPONSE_FREQS): number {
  const mid = mean(
    db.filter((_, i) => freqs[i] >= MID_HZ[0] && freqs[i] <= MID_HZ[1]),
  );
  return (
    freqs.find((f) => {
      const above = db
        .filter((_, i) => freqs[i] >= f && freqs[i] <= f * REACH_WIDTH)
        .sort((a, b) => a - b);
      return above[Math.floor(above.length / 2)] >= mid - PLAYS_WITHIN_DB;
    }) ?? freqs[0]
  );
}

/** Whether noise left enough of the bass to judge it by. */
export const bassHeard = (trusted?: [number, number]) =>
  (trusted?.[0] ?? 0) <= HIGHEST_START_HZ;

/** The same range for all of them, or a placement that loses the lowest notes would get off
 *  more lightly than one that plays them. */
export function bassRange(
  curves: Curve[],
  freqs: number[] = RESPONSE_FREQS,
): [number, number] {
  const deepest = Math.min(...curves.map((c) => reach(c.db, freqs)));
  const clear = Math.max(...curves.map((c) => c.trusted?.[0] ?? 0));
  return [
    Math.min(HIGHEST_START_HZ, Math.max(LOWEST_HZ, deepest, clear)),
    TOP_HZ,
  ];
}

export function bassFigures(
  db: number[],
  [from, to]: [number, number],
  freqs: number[] = RESPONSE_FREQS,
): BassFigures {
  const wanted = targetCurve({ kind: "house" }, freqs);
  const off = db.map((v, i) => v - wanted[i]);
  const points = freqs
    .filter((f) => f >= from && f <= to)
    .map((freq) => ({
      freq,
      db: mean(
        off.filter(
          (_, j) => Math.abs(Math.log2(freqs[j] / freq)) <= SMOOTH_OCTAVES,
        ),
      ),
    }));
  const level = mean(points.map((p) => p.db));
  const around = points.map((p) => ({ ...p, db: p.db - level }));
  const peak = around.reduce((a, b) => (b.db > a.db ? b : a));
  const dip = around.reduce((a, b) => (b.db < a.db ? b : a));
  const rough = Math.sqrt(
    mean(around.map(({ db: v }) => (v > 0 ? PEAK_WEIGHT : 1) * v * v)),
  );
  return {
    uneven: Math.sqrt(mean(around.map((p) => p.db * p.db))),
    peak,
    dip,
    level,
    score: rough + WEAK_WEIGHT * Math.max(0, -level - WEAK_FROM_DB),
  };
}
