// Automatic room correction, in the spirit of REW's auto EQ: in the bass and room range
// (up to about 500 Hz) mostly cuts of peaks with a few narrow bands, boosts of at most +3 dB
// and never below the speaker's own lower limit; above that only broad, small corrections,
// since a phone microphone and its placement are uncertain there. Claude AI, 2026-11-22.
import { bandResponse } from "../biquad";
import { newBand, type EqBand } from "../model";
import { RESPONSE_FREQS } from "./analysis";

export const ROOM_LIMIT_HZ = 500;
export const MAX_BANDS = 10;
const MAX_BOOST = 3;
const MAX_CUT_LF = -12;
const MAX_HF = 3;
const LF_Q: [number, number] = [0.7, 8];
const HF_Q: [number, number] = [0.4, 1.5];
const STOP_LF_DB = 1;
const STOP_HF_DB = 1.5;
/** No band above this: a phone microphone and its angle decide too much up there. */
const TOP_HZ = 12000;
const MIN_GAIN = 0.5;
const LOUD_WEIGHT = 3;
const ROLL_OFF_MARGIN = Math.SQRT2;

export type TargetKind = "flat" | "house" | "custom";

export interface TargetOptions {
  kind: TargetKind;
  /** custom: bass lift and treble tilt, dB */
  bass?: number;
  treble?: number;
}

/** The target curve on `freqs`: flat, a room ("house") curve with a soft bass lift and a
 *  gently falling top, or your own bass/treble. */
export function targetCurve(
  options: TargetOptions,
  freqs: number[] = RESPONSE_FREQS,
): number[] {
  if (options.kind === "flat") return freqs.map(() => 0);
  const bass = options.kind === "house" ? 4 : (options.bass ?? 0);
  const treble = options.kind === "house" ? -2 : (options.treble ?? 0);
  const lift = bandResponse(
    { ...newBand(120, "LSC"), gain: bass, q: 0.6 },
    freqs,
  );
  const tilt = bandResponse(
    { ...newBand(6000, "HSC"), gain: treble, q: 0.6 },
    freqs,
  );
  return freqs.map((_, i) => lift[i] + tilt[i]);
}

/** Where the speaker stops playing bass: the lowest frequency still within 6 dB of its
 *  100 Hz–1 kHz level, going down from 100 Hz. */
export function lowerLimit(
  measured: number[],
  freqs: number[] = RESPONSE_FREQS,
): number {
  const mid = measured.filter((_, i) => freqs[i] >= 100 && freqs[i] <= 1000);
  const level = mid.reduce((s, v) => s + v, 0) / Math.max(mid.length, 1);
  let limit = freqs[0];
  for (let i = freqs.findIndex((f) => f >= 100); i >= 0; i--) {
    if (measured[i] < level - 6) {
      limit = freqs[i + 1] ?? freqs[i];
      break;
    }
  }
  return limit;
}

export interface FitResult {
  bands: EqBand[];
  /** the response the correction is expected to give */
  predicted: number[];
  /** the target, at the level of the measurement */
  target: number[];
  lowerLimit: number;
}

interface Ctx {
  freqs: number[];
  measured: number[];
  target: number[];
  weight: number[];
  /** below the lower limit only too loud counts */
  belowLimit: boolean[];
}

const isLow = (f: number) => f <= ROOM_LIMIT_HZ;
const clamp = (v: number, lo: number, hi: number) =>
  Math.max(lo, Math.min(hi, v));

function constrain(band: EqBand, limit: number): EqBand {
  const low = isLow(band.freq);
  const [qLo, qHi] = low ? LF_Q : HF_Q;
  // a cut may sit in the roll-off, a boost only above it
  const freq = clamp(
    band.freq,
    Math.max(20, band.gain > 0 ? limit : limit / ROLL_OFF_MARGIN),
    TOP_HZ,
  );
  let gain = low
    ? clamp(band.gain, MAX_CUT_LF, MAX_BOOST)
    : clamp(band.gain, -MAX_HF, MAX_HF);
  // a boost in the room range stays broad: narrow dips are nulls no EQ can fill
  let q = clamp(band.q, qLo, qHi);
  if (low && gain > 0) q = Math.min(q, 2);
  gain = Math.round(gain * 10) / 10;
  q = Math.round(q * 1000) / 1000;
  return { ...band, freq: Math.round(freq * 10) / 10, gain, q };
}

function correction(bands: EqBand[], freqs: number[]): number[] {
  const out = freqs.map(() => 0);
  for (const b of bands)
    bandResponse(b, freqs).forEach((v, i) => (out[i] += v));
  return out;
}

const PENALTY = 50;

function cost(ctx: Ctx, corr: number[]): number {
  let c = 0;
  for (let i = 0; i < ctx.freqs.length; i++) {
    let e = ctx.measured[i] + corr[i] - ctx.target[i];
    if (ctx.belowLimit[i]) e = Math.max(e, 0);
    // in the room range, too loud counts more: a boost may never feed a room mode
    const loud = e > 0 && isLow(ctx.freqs[i]) ? LOUD_WEIGHT : 1;
    c += ctx.weight[i] * loud * e * e;
    // bands together may not boost more than one band may, nor below the limit
    const cap = ctx.belowLimit[i]
      ? 0.5
      : isLow(ctx.freqs[i])
        ? MAX_BOOST
        : MAX_HF;
    if (corr[i] > cap) c += PENALTY * (corr[i] - cap) ** 2;
  }
  return c;
}

/** Local pattern search on one band's frequency, gain and Q, the others fixed. */
function refine(
  ctx: Ctx,
  bands: EqBand[],
  idx: number,
  limit: number,
): EqBand[] {
  let best = bands;
  let bestCost = cost(ctx, correction(best, ctx.freqs));
  let step = { f: 1 / 12, g: 0.5, q: 1.25 };
  for (let iter = 0; iter < 60; iter++) {
    let improved = false;
    const b = best[idx];
    const trials: Partial<EqBand>[] = [
      { freq: b.freq * Math.pow(2, step.f) },
      { freq: b.freq * Math.pow(2, -step.f) },
      { gain: b.gain + step.g },
      { gain: b.gain - step.g },
      { q: b.q * step.q },
      { q: b.q / step.q },
    ];
    for (const t of trials) {
      const cand = best.map((x, i) =>
        i === idx ? constrain({ ...x, ...t }, limit) : x,
      );
      const c = cost(ctx, correction(cand, ctx.freqs));
      if (c < bestCost - 1e-9) {
        best = cand;
        bestCost = c;
        improved = true;
      }
    }
    if (!improved) {
      step = { f: step.f / 2, g: step.g / 2, q: Math.sqrt(step.q) };
      if (step.g < 0.05) break;
    }
  }
  return best;
}

/** The correction bands that bring `measured` (dB on `freqs`) closest to the target. */
export function autoFit(
  measured: number[],
  options: TargetOptions,
  freqs: number[] = RESPONSE_FREQS,
): FitResult {
  const raw = targetCurve(options, freqs);
  // the target at the measurement's level (its 300 Hz–3 kHz average)
  const idx = freqs
    .map((f, i) => (f >= 300 && f <= 3000 ? i : -1))
    .filter((i) => i >= 0);
  const offset =
    idx.reduce((s, i) => s + measured[i] - raw[i], 0) / Math.max(idx.length, 1);
  const target = raw.map((v) => v + offset);
  // the speaker's own roll-off is never lifted: no boost below half an octave above the
  // point where it has fallen 6 dB
  const limit = lowerLimit(measured, freqs) * ROLL_OFF_MARGIN;
  const ctx: Ctx = {
    freqs,
    measured,
    target,
    // what a phone hears is least sure at the top
    weight: freqs.map((f) =>
      f < 20 ? 0 : isLow(f) ? 1 : f > 12000 ? 0.15 : 0.4,
    ),
    belowLimit: freqs.map((f) => f < limit),
  };
  let bands: EqBand[] = [];
  // places a band was tried at but did not help enough
  const tried: number[] = [];
  for (
    let attempt = 0;
    attempt < MAX_BANDS * 3 && bands.length < MAX_BANDS;
    attempt++
  ) {
    const corr = correction(bands, freqs);
    // the largest weighted error that a band may fix
    let pick = -1;
    let pickScore = 0;
    for (let i = 0; i < freqs.length; i++) {
      const f = freqs[i];
      if (f < limit || f > TOP_HZ) continue;
      // a place a band already works on is left to that band
      if (bands.some((b) => Math.abs(Math.log2(b.freq / f)) < 0.25)) continue;
      if (tried.some((t) => Math.abs(Math.log2(t / f)) < 0.25)) continue;
      const e = measured[i] + corr[i] - target[i];
      const stop = isLow(f) ? STOP_LF_DB : STOP_HF_DB;
      if (Math.abs(e) < stop) continue;
      // in the room range a dip is only filled a little, and never below the limit
      const score =
        (isLow(f) ? 1 : 0.6) * (e > 0 ? e : Math.min(-e, MAX_BOOST) * 0.6);
      if (score > pickScore) {
        pickScore = score;
        pick = i;
      }
    }
    if (pick < 0) break;
    const f0 = freqs[pick];
    const e0 = measured[pick] + corr[pick] - target[pick];
    const start = constrain(
      { ...newBand(f0), gain: -e0, q: isLow(f0) ? 4 : 1 },
      limit,
    );
    const before = cost(ctx, corr);
    const next = refine(ctx, [...bands, start], bands.length, limit);
    const after = cost(ctx, correction(next, freqs));
    if (after > before * 0.99) {
      tried.push(f0);
      continue;
    }
    bands = next;
  }
  // a last pass over all bands together; bands that end up doing next to nothing go
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < bands.length; i++) bands = refine(ctx, bands, i, limit);
    bands = bands.filter((b) => Math.abs(b.gain) >= MIN_GAIN);
  }
  bands = bands.sort((a, b) => a.freq - b.freq);
  const corr = correction(bands, freqs);
  return {
    bands,
    predicted: measured.map((v, i) => v + corr[i]),
    target,
    lowerLimit: limit,
  };
}
