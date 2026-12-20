// How long a room takes to go quiet (reverberation time), from an impulse response.
//
// Per octave band: the energy that is still to come at every moment (backward integration,
// Schroeder), with the noise taken out and the part hidden under it added back (Lundeby). The
// fall from -5 to -25 dB (T20) and to -35 dB (T30) is drawn out to 60 dB. Below 250 Hz single
// resonances rule a living room and one number says little, so the bass is left alone.
// Claude AI, 2026-12-20.
import { fft } from "../fir";

export const DECAY_BANDS = [250, 500, 1000, 2000, 4000] as const;

export interface BandDecay {
  hz: number;
  /** seconds for 60 dB, from the first 20 and the first 30 dB; null where noise hid them */
  t20: number | null;
  t30: number | null;
}
export interface Decay {
  bands: BandDecay[];
  /** the middle of 500 Hz and 1 kHz, from T20; null when the recording cannot tell */
  seconds: number | null;
  /** it falls fast at first and then slowly, as when an open door lets a hall ring along */
  doubleSlope: boolean;
}

/** The fit must end this far above the noise. */
const OVER_NOISE_DB = 10;
/** T30 this much longer than T20 is a bend and not chance. */
const BEND = 1.15;
/** A filter of one octave rings itself; shorter than this it is the filter that is measured. */
const SHORTEST_PERIODS = 15;

const nextPow2 = (n: number) => {
  let p = 1;
  while (p < n) p *= 2;
  return p;
};

/** The squared signal in each octave band, filtered without moving it in time. */
function bandPowers(ir: Float64Array, fs: number): Float64Array[] {
  // a quarter second of silence, so the end does not wrap round into the start
  const n = nextPow2(ir.length + Math.round(0.25 * fs));
  const re = new Float64Array(n);
  const im = new Float64Array(n);
  re.set(ir);
  fft(re, im);
  return DECAY_BANDS.map((hz) => {
    const br = new Float64Array(n);
    const bi = new Float64Array(n);
    for (let k = 1; k < n / 2; k++) {
      const f = (k * fs) / n;
      // a third order Butterworth shape, an octave wide
      const x = (f / hz - hz / f) / Math.SQRT1_2;
      const gain = 1 / Math.sqrt(1 + x ** 6);
      if (gain < 1e-4) continue;
      br[k] = re[k] * gain;
      bi[k] = im[k] * gain;
      br[n - k] = br[k];
      bi[n - k] = -bi[k];
    }
    fft(br, bi, true);
    const out = new Float64Array(ir.length);
    for (let i = 0; i < out.length; i++) out[i] = br[i] * br[i];
    return out;
  });
}

/** A straight line through points; null with too few. */
function line(
  t: number[],
  db: number[],
): { slope: number; at0: number } | null {
  const n = t.length;
  if (n < 3) return null;
  const mt = t.reduce((s, v) => s + v, 0) / n;
  const md = db.reduce((s, v) => s + v, 0) / n;
  let up = 0;
  let down = 0;
  for (let i = 0; i < n; i++) {
    up += (t[i] - mt) * (db[i] - md);
    down += (t[i] - mt) ** 2;
  }
  const slope = up / down;
  return { slope, at0: md - slope * mt };
}

const toDb = (v: number) => 10 * Math.log10(Math.max(v, 1e-30));
const mean = (p: Float64Array, from: number, to: number) => {
  let sum = 0;
  for (let i = from; i < to; i++) sum += p[i];
  return sum / Math.max(1, to - from);
};

interface Knee {
  /** the sample where the fall meets the noise */
  at: number;
  /** noise power per sample */
  noise: number;
  /** dB per second near there */
  slope: number;
}

/** Where the fall disappears in the noise, found by closing in on it a few times. */
function findKnee(p: Float64Array, fs: number): Knee | null {
  const n = p.length;
  let block = Math.round(0.02 * fs);
  let noise = mean(p, Math.floor(n * 0.9), n);
  let knee = n;
  let slope = 0;
  for (let round = 0; round < 6; round++) {
    const t: number[] = [];
    const db: number[] = [];
    for (let at = 0; at + block <= n; at += block) {
      t.push((at + block / 2) / fs);
      db.push(toDb(mean(p, at, at + block)));
    }
    const floor = toDb(noise);
    const top = db.indexOf(Math.max(...db));
    // at first all of the fall, then only the lowest 20 dB of it, where it meets the noise
    let end = top;
    while (end < db.length && db[end] > floor + 8) end++;
    let from = top;
    if (round > 0) while (from < end && db[from] > floor + 28) from++;
    if (end - from < 4) from = Math.max(top, end - 4);
    const fit = line(t.slice(from, end), db.slice(from, end));
    if (!fit || fit.slope >= -1) return null;
    slope = fit.slope;
    const next = Math.round(((floor - fit.at0) / slope) * fs);
    const moved = Math.abs(next - knee);
    knee = Math.min(n, Math.max(0, next));
    // the noise from where the fall is 10 dB under it
    const quiet = Math.min(knee + Math.round((-10 / slope) * fs), n * 0.9);
    noise = mean(p, Math.floor(quiet), n);
    block = Math.max(16, Math.round((-3 / slope) * fs));
    if (round > 1 && moved < 0.002 * fs) break;
  }
  return knee > 0 ? { at: knee, noise, slope } : null;
}

function bandDecay(p: Float64Array, fs: number, hz: number): BandDecay {
  const nothing = { hz, t20: null, t30: null };
  const knee = findKnee(p, fs);
  if (!knee) return nothing;
  // what is under the noise: the rest of a fall that went on as it did
  const perSample = (-knee.slope * Math.LN10) / 10 / fs;
  let rest = knee.noise / perSample;
  const end = Math.min(knee.at, p.length);
  const left = new Float64Array(end);
  for (let i = end - 1; i >= 0; i--) {
    rest += p[i] - knee.noise;
    left[i] = rest;
  }
  const all = left[0];
  if (!(all > 0)) return nothing;
  const every = Math.max(1, Math.round(fs / 2000));
  // the fall has to be followed well above the noise
  const followed = knee.at - (OVER_NOISE_DB / -knee.slope) * fs;
  const time = (low: number): number | null => {
    const t: number[] = [];
    const db: number[] = [];
    let i = 0;
    while (i < end && toDb(left[i] / all) > -5) i++;
    for (; i < end; i += every) {
      const v = toDb(left[i] / all);
      if (v < low) break;
      t.push(i / fs);
      db.push(v);
    }
    if (i >= end || i > followed) return null;
    const fit = line(t, db);
    if (!fit || fit.slope >= 0) return null;
    const seconds = -60 / fit.slope;
    return seconds * hz < SHORTEST_PERIODS ? null : seconds;
  };
  return { hz, t20: time(-25), t30: time(-35) };
}

const average = (v: number[]) => v.reduce((s, x) => s + x, 0) / v.length;

/** How much longer T30 is than T20; null where one of them is missing. */
const bendOf = (b: BandDecay | undefined): number | null =>
  b && b.t20 !== null && b.t30 !== null ? b.t30 / b.t20 : null;

function summary(
  bands: BandDecay[],
  bend: (b: BandDecay) => number | null = bendOf,
): Decay {
  const middle = bands.filter((b) => b.hz === 500 || b.hz === 1000);
  const t20 = middle.flatMap((b) => (b.t20 === null ? [] : [b.t20]));
  const bends = middle.filter((b) => (bend(b) ?? 0) > BEND);
  return {
    bands,
    seconds: t20.length === middle.length && t20.length ? average(t20) : null,
    doubleSlope: bends.length === middle.length && bends.length > 0,
  };
}

/** The sample where the sound arrives: the first within 20 dB of the loudest. */
function arrival(ir: Float64Array): number {
  let peak = 0;
  for (const v of ir) peak = Math.max(peak, Math.abs(v));
  return peak > 0 ? ir.findIndex((v) => Math.abs(v) >= peak * 0.1) : -1;
}

/** How long the room rings, from one impulse response. It must hold the fall and some of the
 *  quiet after it, and nothing but them (see impulse.ts). */
export function estimateDecay(ir: Float64Array, sampleRate: number): Decay {
  const start = arrival(ir);
  const sound = start < 0 ? ir.subarray(0, 0) : ir.subarray(start);
  if (sound.length < 0.25 * sampleRate)
    return summary(DECAY_BANDS.map((hz) => ({ hz, t20: null, t30: null })));
  const powers = bandPowers(sound, sampleRate);
  return summary(
    DECAY_BANDS.map((hz, i) => bandDecay(powers[i], sampleRate, hz)),
  );
}

/** Several positions together. A band counts when at least half of them could tell. */
export function averageDecay(decays: Decay[]): Decay {
  const of = (hz: number, value: (b?: BandDecay) => number | null) => {
    const v = decays.flatMap((d) => {
      const t = value(d.bands.find((b) => b.hz === hz));
      return t === null ? [] : [t];
    });
    return v.length && v.length * 2 >= decays.length ? average(v) : null;
  };
  return summary(
    DECAY_BANDS.map((hz) => ({
      hz,
      t20: of(hz, (b) => b?.t20 ?? null),
      t30: of(hz, (b) => b?.t30 ?? null),
    })),
    // position by position: the averages above can be of different positions, and two rates
    // that differ for that reason are not a bend
    (b) => of(b.hz, bendOf),
  );
}

// ---------- in words ----------
export type DecayWord = "dampened" | "normal" | "rings";

/** m³ of an ordinary living room. */
const ORDINARY_VOLUME = 50;
const ORDINARY_SECONDS = 0.45;

/** What a decay time means in a room of this size: a large room may ring longer before anybody
 *  minds. With an unknown size only the clear cases get a word other than normal. */
export function decayWord(seconds: number, volume?: number): DecayWord {
  const known = volume !== undefined && volume > 0;
  const usual =
    ORDINARY_SECONDS *
    Math.cbrt((known ? volume : ORDINARY_VOLUME) / ORDINARY_VOLUME);
  const [low, high] = known ? [0.65, 1.45] : [0.55, 1.75];
  if (seconds < usual * low) return "dampened";
  return seconds > usual * high ? "rings" : "normal";
}
