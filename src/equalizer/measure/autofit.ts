// Automatic room correction, in the spirit of REW's auto EQ: in the bass and room range
// (up to about 500 Hz) mostly cuts of peaks with a few narrow bands, boosts of at most +3 dB
// and never below the speaker's own lower limit; above that only broad, small corrections,
// since a phone microphone and its placement are uncertain there. Claude AI, 2026-11-22.
import { bandResponse } from "../biquad";
import { safePreamp } from "../chain";
import { emptyModel, newBand, type EqBand, type EqModel } from "../model";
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
/** Too loud counts a little more than too quiet. Much more than this makes the sound thin: all
 *  peaks go and the dips between them stay. */
const LOUD_WEIGHT = 1.5;
/** How much of an error is corrected. The next seat never has all of what was measured in this
 *  one, and the last few dB are as often the place of the microphone as the room. */
const CORRECT_SHARE = 0.8;
/** … and with an unknown microphone, above the bass: part of a peak there may be its own. */
const UNSURE_SHARE = 0.65;
const ROLL_OFF_MARGIN = Math.SQRT2;
/** An unknown microphone may hear less and less bass from here down. Too little bass is then as
 *  likely its own, and is not filled; what is too loud even so is too loud. */
const UNSURE_BELOW_HZ = 150;

/** How far up a correction may go. Without a calibrated microphone the treble of a
 *  measurement says as much about the phone as about the room. */
export const FIT_RANGES = { bass: 300, mid: 1000, full: 20000 } as const;
export type FitRange = keyof typeof FIT_RANGES;
export const defaultRange = (trustedMic: boolean): FitRange =>
  trustedMic ? "full" : "mid";

export type TargetKind = "flat" | "house" | "car" | "custom";

export interface TargetOptions {
  kind: TargetKind;
  /** custom: bass lift and treble tilt, dB */
  bass?: number;
  treble?: number;
}

const LIMIT_DB = 6;
const LIMIT_SPAN = 1.6;
/** A speaker with no bass at all. */
const LIMIT_TOP_HZ = 150;

export interface FitOptions extends TargetOptions {
  /** nothing is corrected above this */
  maxHz?: number;
  /** the part of the measurement that stood clear of the noise, Hz */
  trusted?: [number, number];
  /** the microphone's own response is known: only then does missing bass say something about
   *  the speaker */
  knownMic?: boolean;
  /** known lowest useful frequency of the speaker (from catalogue or placement), Hz */
  speakerLowestHz?: number | null;
  /** how much the places disagree at each of the frequencies, dB */
  spread?: number[];
}

/** The lift of the bass, dB, and the middle of its slope, Hz. A car's small cabin lifts the bass
 *  by itself, and music sounds right there with far more of it than in a room: held to a room's
 *  curve a car sounds thin. */
const LIFT = { house: [4, 120], car: [11, 130] } as const;
const LIFT_HZ = 120;

/** A space that rings this short is no room but a car's cabin. */
const CABIN_DECAY_S = 0.12;
export const defaultTarget = (decayS?: number | null): TargetKind =>
  decayS && decayS <= CABIN_DECAY_S ? "car" : "house";

/** The target curve on `freqs`: flat, a room ("house") curve with a soft bass lift and a
 *  gently falling top, the same with a car's full bass, or your own bass/treble. */
export function targetCurve(
  options: TargetOptions,
  freqs: number[] = RESPONSE_FREQS,
): number[] {
  if (options.kind === "flat") return freqs.map(() => 0);
  const [bass, middle] =
    options.kind === "custom"
      ? [options.bass ?? 0, LIFT_HZ]
      : LIFT[options.kind];
  const treble = options.kind === "custom" ? (options.treble ?? 0) : -2;
  const lift = bandResponse(
    { ...newBand(middle, "LSC"), gain: bass, q: 0.6 },
    freqs,
  );
  const tilt = bandResponse(
    { ...newBand(6000, "HSC"), gain: treble, q: 0.6 },
    freqs,
  );
  return freqs.map((_, i) => lift[i] + tilt[i]);
}

/** Where the speaker stops playing bass: the lowest frequency that, with the notes just above
 *  it, is within 6 dB of its 100 Hz–1 kHz level. Sought from the bottom up: a dip further up
 *  is the room's, as the speaker plays on below it. Below `heardFrom` there was only noise,
 *  which says nothing about the speaker. */
export function lowerLimit(
  measured: number[],
  freqs: number[] = RESPONSE_FREQS,
  heardFrom = 0,
): number {
  const meanOver = (lo: number, hi: number) => {
    const at = measured.filter((_, i) => freqs[i] >= lo && freqs[i] <= hi);
    return at.reduce((s, v) => s + v, 0) / Math.max(at.length, 1);
  };
  const floor = meanOver(100, 1000) - LIMIT_DB;
  const found = freqs.find(
    (f, i) =>
      f >= heardFrom &&
      f <= LIMIT_TOP_HZ &&
      measured[i] >= floor &&
      meanOver(f, f * LIMIT_SPAN) >= floor,
  );
  return found ?? LIMIT_TOP_HZ;
}

export interface FitResult {
  bands: EqBand[];
  /** the response the correction is expected to give */
  predicted: number[];
  /** the target, at the level of the measurement */
  target: number[];
  lowerLimit: number;
  /** a cut below what the speaker can play, when it does not reach deep */
  protect: EqBand | null;
  /** the deepest hole that was left alone, Hz */
  hole: number | null;
  /** where the places disagree most on something that would be corrected, Hz */
  uneven: number | null;
}

const AGREE_DB = 3;
const SOFTEN_DB = 3;
const UNEVEN_AT = 0.7;
const UNEVEN_ERROR_DB = 3;

/** How much of a correction is made where the places disagree by `spread` dB: what is right
 *  in one seat is wrong in the next. All of it up to 3 dB, half of it at 6 dB. */
export const confidence = (spread: number) =>
  1 / (1 + (Math.max(0, spread - AGREE_DB) / SOFTEN_DB) ** 2);

interface Ctx {
  freqs: number[];
  measured: number[];
  target: number[];
  weight: number[];
  /** below the lower limit, where the bass is never lifted */
  noLift: boolean[];
  /** narrow, deep holes: the room cancels the sound there, and no boost fills them */
  hole: boolean[];
  /** above the correction range: how strongly the bands are kept from working there */
  outside: number[];
}

/** What a band of the correction range may still do above it fades out over half an octave. */
const OUTSIDE_FADE_OCTAVES = 0.5;
const OUTSIDE_WEIGHT = 6;

const HOLE_DB = 5;
const HOLE_SIDE_DB = 0.5;
/** A lift of the notes around a hole costs this much inside it. */
const HOLE_WEIGHT = 4;
const HOLE_HALF_OCTAVE = 0.5;
const HOLE_TOP_HZ = 1000;

/** Where the curve lies far below the octave around it. */
export function holes(
  measured: number[],
  freqs: number[] = RESPONSE_FREQS,
): boolean[] {
  const under = measured.map((v, i) => {
    const near = measured
      .filter(
        (_, j) => Math.abs(Math.log2(freqs[j] / freqs[i])) <= HOLE_HALF_OCTAVE,
      )
      .sort((a, b) => a - b);
    return near[Math.floor(near.length / 2)] - v;
  });
  const out = under.map((d, i) => d > HOLE_DB && freqs[i] <= HOLE_TOP_HZ);
  // with its sides, or a band would be put on those and lift the hole as well
  for (const dir of [1, -1])
    for (
      let i = dir > 0 ? 1 : out.length - 2;
      i > 0 && i < out.length - 1;
      i += dir
    )
      if (out[i - dir] && under[i] > HOLE_SIDE_DB) out[i] = true;
  return out;
}

const isLow = (f: number) => f <= ROOM_LIMIT_HZ;
const clamp = (v: number, lo: number, hi: number) =>
  Math.max(lo, Math.min(hi, v));

/** Where a correction may work, Hz. */
interface Range {
  /** the speaker's lower limit */
  limit: number;
  /** lowest frequency where booming peaks may be cut */
  cutFrom: number;
  /** nothing is lifted below this */
  liftFrom: number;
  top: number;
}

function constrain(band: EqBand, range: Range): EqBand {
  const low = isLow(band.freq);
  const [qLo, qHi] = low ? LF_Q : HF_Q;
  // a cut may sit in the roll-off, a boost only above it
  const freq = clamp(
    band.freq,
    Math.max(
      20,
      band.gain > 0 ? range.liftFrom : range.cutFrom / ROLL_OFF_MARGIN,
    ),
    range.top,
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
    if (ctx.outside[i]) {
      c += ctx.outside[i] * corr[i] * corr[i];
      continue;
    }
    const bare = ctx.measured[i] - ctx.target[i];
    let e = bare + corr[i];
    // below the limit and in a hole nothing is filled, but it is not made deeper either: the
    // foot of a wide cut would take bass that is already short
    if (ctx.noLift[i] || ctx.hole[i])
      e = e > 0 ? e : Math.min(0, e - Math.min(0, bare));
    // in the room range, too loud counts more: a boost may never feed a room mode
    const loud = e > 0 && isLow(ctx.freqs[i]) ? LOUD_WEIGHT : 1;
    c += ctx.weight[i] * loud * e * e;
    if (ctx.hole[i] && corr[i] > 0) c += HOLE_WEIGHT * corr[i] * corr[i];
    // bands together may not boost more than one band may, nor below the limit
    const cap = ctx.noLift[i] ? 0.5 : isLow(ctx.freqs[i]) ? MAX_BOOST : MAX_HF;
    if (corr[i] > cap) c += PENALTY * (corr[i] - cap) ** 2;
  }
  return c;
}

/** Local pattern search on one band's frequency, gain and Q, the others fixed. */
function refine(
  ctx: Ctx,
  bands: EqBand[],
  idx: number,
  range: Range,
): EqBand[] {
  // only this band changes, so the others are added up once
  const others = correction(
    bands.filter((_, i) => i !== idx),
    ctx.freqs,
  );
  const costWith = (band: EqBand) => {
    const own = bandResponse(band, ctx.freqs);
    return cost(
      ctx,
      others.map((v, i) => v + own[i]),
    );
  };
  let b = bands[idx];
  let bestCost = costWith(b);
  let step = { f: 1 / 12, g: 0.5, q: 1.25 };
  for (let iter = 0; iter < 60; iter++) {
    let improved = false;
    const trials: Partial<EqBand>[] = [
      { freq: b.freq * Math.pow(2, step.f) },
      { freq: b.freq * Math.pow(2, -step.f) },
      { gain: b.gain + step.g },
      { gain: b.gain - step.g },
      { q: b.q * step.q },
      { q: b.q / step.q },
    ];
    for (const t of trials) {
      const cand = constrain({ ...b, ...t }, range);
      const c = costWith(cand);
      if (c < bestCost - 1e-9) {
        b = cand;
        bestCost = c;
        improved = true;
      }
    }
    if (!improved) {
      step = { f: step.f / 2, g: step.g / 2, q: Math.sqrt(step.q) };
      if (step.g < 0.05) break;
    }
  }
  return bands.map((x, i) => (i === idx ? b : x));
}

/** A speaker that stops above this gets a cut an octave further down: it only strains there,
 *  and the cut is not heard where it does play. Never by an unknown microphone: a phone that
 *  does not hear the deep bass looks just like a speaker that does not play it. */
const PROTECT_FROM_HZ = 40;
const PROTECT_AT = 0.5;

/** The EQ a measurement gives, complete: it starts from nothing and belongs to its room. */
export function measuredEq(fit: FitResult, playerId: string): EqModel {
  const model: EqModel = {
    ...emptyModel(),
    bands: fit.protect ? [fit.protect, ...fit.bands] : fit.bands,
    room: playerId,
  };
  return { ...model, preamp: safePreamp(model) };
}

/** The correction bands that bring `measured` (dB on `freqs`) closest to the target. */
export function autoFit(
  measured: number[],
  options: FitOptions,
  freqs: number[] = RESPONSE_FREQS,
): FitResult {
  const maxHz = Math.min(
    options.maxHz ?? FIT_RANGES.full,
    options.trusted?.[1] ?? FIT_RANGES.full,
  );
  const top = Math.min(TOP_HZ, maxHz);
  const raw = targetCurve(options, freqs);
  // the target at the measurement's level (its 300 Hz–3 kHz average)
  const idx = freqs
    .map((f, i) => (f >= 300 && f <= 3000 ? i : -1))
    .filter((i) => i >= 0);
  const offset =
    idx.reduce((s, i) => s + measured[i] - raw[i], 0) / Math.max(idx.length, 1);
  const target = raw.map((v) => v + offset);
  // what the bands aim for: most of the way to the target, less where the places disagree
  const sure = freqs.map((_, i) => confidence(options.spread?.[i] ?? 0));
  const share = (f: number) =>
    options.knownMic || f < UNSURE_BELOW_HZ ? CORRECT_SHARE : UNSURE_SHARE;
  const aim = target.map(
    (t, i) => measured[i] + (t - measured[i]) * sure[i] * share(freqs[i]),
  );
  // the speaker's own roll-off is never lifted: no boost below half an octave above the
  // point where it has fallen 6 dB
  const heardFrom = options.trusted?.[0] ?? 0;
  const reach = lowerLimit(measured, freqs, heardFrom);
  const limit = Math.max(reach * ROLL_OFF_MARGIN, heardFrom);
  const speakerLimit =
    options.speakerLowestHz && options.speakerLowestHz > 0
      ? options.speakerLowestHz
      : 25;
  const cutFrom = options.knownMic
    ? limit
    : Math.max(20, heardFrom, Math.min(limit, speakerLimit));
  const range: Range = {
    limit,
    cutFrom,
    liftFrom: options.knownMic ? limit : Math.max(limit, UNSURE_BELOW_HZ),
    top,
  };
  const hole = holes(measured, freqs);
  const ctx: Ctx = {
    freqs,
    measured,
    target: aim,
    // what a phone hears is least sure at the top
    weight: freqs.map((f) =>
      f < 20 ? 0 : isLow(f) ? 1 : f > 12000 ? 0.15 : 0.4,
    ),
    noLift: freqs.map((f) => f < range.liftFrom),
    hole,
    outside: freqs.map((f) =>
      f <= maxHz
        ? 0
        : OUTSIDE_WEIGHT *
          Math.min(1, Math.log2(f / maxHz) / OUTSIDE_FADE_OCTAVES),
    ),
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
      if (f < range.cutFrom || f > top) continue;
      // a place a band already works on is left to that band
      if (bands.some((b) => Math.abs(Math.log2(b.freq / f)) < 0.25)) continue;
      if (tried.some((t) => Math.abs(Math.log2(t / f)) < 0.25)) continue;
      const e = measured[i] + corr[i] - aim[i];
      if (e < 0 && (hole[i] || f < range.liftFrom)) continue;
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
    const e0 = measured[pick] + corr[pick] - aim[pick];
    const start = constrain(
      { ...newBand(f0), gain: -e0, q: isLow(f0) ? 4 : 1 },
      range,
    );
    const before = cost(ctx, corr);
    const next = refine(ctx, [...bands, start], bands.length, range);
    const after = cost(ctx, correction(next, freqs));
    if (after > before * 0.99) {
      tried.push(f0);
      continue;
    }
    bands = next;
  }
  // a last pass over all bands together; bands that end up doing next to nothing go
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < bands.length; i++) bands = refine(ctx, bands, i, range);
    bands = bands.filter((b) => Math.abs(b.gain) >= MIN_GAIN);
  }
  bands = bands.sort((a, b) => a.freq - b.freq);
  // the fall itself must have been heard, not lost in the noise
  const protect =
    options.knownMic &&
    reach >= Math.max(PROTECT_FROM_HZ, heardFrom * ROLL_OFF_MARGIN) &&
    maxHz >= reach
      ? newBand(Math.round(reach * PROTECT_AT), "HP")
      : null;
  const corr = correction(protect ? [protect, ...bands] : bands, freqs);
  let deepest = -1;
  hole.forEach((is, i) => {
    if (!is || freqs[i] < limit || freqs[i] > maxHz) return;
    if (deepest < 0 || measured[i] < measured[deepest]) deepest = i;
  });
  let uneven = -1;
  freqs.forEach((f, i) => {
    if (f < limit || f > Math.min(maxHz, HOLE_TOP_HZ) || sure[i] > UNEVEN_AT)
      return;
    if (Math.abs(measured[i] - target[i]) < UNEVEN_ERROR_DB) return;
    if (uneven < 0 || sure[i] < sure[uneven]) uneven = i;
  });
  return {
    uneven: uneven < 0 ? null : freqs[uneven],
    protect,
    hole: deepest < 0 ? null : freqs[deepest],
    bands,
    predicted: measured.map((v, i) => v + corr[i]),
    target,
    lowerLimit: limit,
  };
}
