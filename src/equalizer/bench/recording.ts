// From the measurement file to what a phone records of it: the player's and the recorder's
// clocks, a late start, gaps, a room, noise, a microphone that clips. Claude AI, 2026-12-20.
import { logSweep } from "../measure/sweep";
import {
  FS,
  gaussian,
  impulse,
  random,
  transform,
  type Path,
} from "./acoustics";

/** Seconds of recording: shorter than the app's, so the transforms stay at 2^20. */
export const RECORD_S = 12.5;
const N = 1 << 20;

export interface Playback {
  /** when the speaker starts, s into the recording */
  late?: number;
  /** the recorder's clock against the player's, parts per million */
  ppm?: number;
  /** the player stops this far into the sweep, s */
  stopsAt?: number;
  /** playback stands still at `at` for `seconds` and goes on where it was */
  stall?: { at: number; seconds: number };
  /** `seconds` of the signal go missing at `at` */
  skip?: { at: number; seconds: number };
  /** the speaker's own level control: how far loud parts are held down (0 none, 1 level) */
  squeeze?: number;
}

const taps = 16;
/** Sample `at` (a fraction) of a signal: windowed sinc. */
function sampleAt(x: Float64Array, at: number): number {
  const i0 = Math.floor(at);
  const frac = at - i0;
  if (frac < 1e-9) return x[i0] ?? 0;
  const s = Math.sin(Math.PI * frac) / Math.PI;
  let sum = 0;
  for (let k = 1 - taps; k <= taps; k++) {
    const v = x[i0 + k];
    if (!v) continue;
    const d = k - frac;
    const w = Math.cos((Math.PI * d) / (2 * taps + 1));
    sum += (v * (k % 2 ? s : -s) * w * w) / d;
  }
  return sum;
}
/** A signal recorded at another rate than it was played at. */
export function resample(
  x: Float64Array,
  from: number,
  to: number,
): Float64Array {
  const out = new Float64Array(Math.floor((x.length * to) / from));
  for (let i = 0; i < out.length; i++) out[i] = sampleAt(x, (i * from) / to);
  return out;
}

let source: Float64Array | null = null;

/** What the microphone's diaphragm hears of the sweep. `peak` is its loudest sample. */
export function hear(p: Path, play: Playback = {}, peak = 0.2): Float64Array {
  source ??= logSweep(FS);
  const at = Math.round((play.late ?? 0.9) * FS);
  const re = new Float64Array(N);
  for (let i = 0; i < source.length; i++) {
    const t = i / FS;
    if (play.stopsAt !== undefined && t > play.stopsAt) break;
    let j = i;
    if (play.stall && t >= play.stall.at)
      j += Math.round(play.stall.seconds * FS);
    if (play.skip && t >= play.skip.at) {
      if (t < play.skip.at + play.skip.seconds) continue;
      j -= Math.round(play.skip.seconds * FS);
    }
    re[at + j] = source[i];
  }
  // both are real, so one transform holds the two; their product is real as well
  const im = new Float64Array(N);
  im.set(impulse(p));
  transform(re, im);
  const pr = new Float64Array(N);
  const pi = new Float64Array(N);
  for (let k = 0; k < N; k++) {
    const m = (N - k) % N;
    pr[k] = (re[k] * im[k] + re[m] * im[m]) / 2;
    pi[k] = (re[m] ** 2 - im[m] ** 2 - re[k] ** 2 + im[k] ** 2) / 4;
  }
  transform(pr, pi, true);
  let out: Float64Array = pr.slice(0, Math.round((RECORD_S + 0.1) * FS));
  if (play.squeeze) out = squeezed(out, play.squeeze);
  if (play.ppm) out = resample(out, FS, FS * (1 + play.ppm / 1e6));
  out = out.slice(0, Math.round(RECORD_S * FS));
  let top = 0;
  for (const v of out) top = Math.max(top, Math.abs(v));
  return out.map((v) => (v * peak) / top);
}

/** A phone that keeps its recording level: gain follows the level of the last 50 ms. */
function squeezed(x: Float64Array, amount: number): Float64Array {
  let top = 0;
  for (const v of x) top = Math.max(top, Math.abs(v));
  const k = 1 - Math.exp(-1 / (0.05 * FS));
  let power = 0;
  return x.map((v) => {
    power += k * (v * v - power);
    const level = Math.max(Math.sqrt(2 * power), top * 0.01) / top;
    return v * Math.pow(level, -amount);
  });
}

export type Noise = "hiss" | "hum" | "speech" | "rumble";
/** Noise as heard by the microphone; `db` is its RMS level, dBFS. */
export function addNoise(
  x: Float64Array,
  kind: Noise,
  db: number,
  seed = 99,
): Float64Array {
  const g = gaussian(seed);
  const r = random(seed + 1);
  const n = new Float64Array(x.length);
  let a = 0;
  let b = 0;
  let loud = 0;
  let left = 0;
  for (let i = 0; i < n.length; i++) {
    const t = i / FS;
    if (kind === "hiss") n[i] = g();
    else if (kind === "hum")
      n[i] = [1, 0.5, 0.7, 0.2, 0.35].reduce(
        (s, v, h) => s + v * Math.sin(2 * Math.PI * 50 * (h + 1) * t + h),
        0,
      );
    else if (kind === "rumble") {
      // traffic: noise that lives below 60 Hz or so
      a += 0.006 * (g() - a);
      b += 0.006 * (a - b);
      n[i] = b;
    } else {
      // syllables with pauses, 150 Hz-3 kHz
      if (left-- <= 0) {
        loud = r() < 0.35 ? 0 : r();
        left = Math.round((0.08 + 0.2 * r()) * FS);
      }
      a += 0.3 * (g() - a);
      b += 0.02 * (a - b);
      n[i] = (a - b) * loud;
    }
  }
  const power = n.reduce((s, v) => s + v * v, 0) / n.length;
  const gain = Math.pow(10, db / 20) / Math.sqrt(power);
  return x.map((v, i) => v + gain * n[i]);
}

/** Converter full scale: what is louder is cut off. */
export const clip = (x: Float64Array, gain: number) =>
  x.map((v) => Math.max(-1, Math.min(1, v * gain)));
