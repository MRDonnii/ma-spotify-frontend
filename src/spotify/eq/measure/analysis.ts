// Room measurement analysis: deconvolution of the recorded sweep into the impulse response
// (its start is found, so the speaker's unknown delay does not matter), the frequency response
// with fractional-octave smoothing, quality checks, averaging of several microphone positions
// and the microphone calibration file. Claude AI, 2026-11-22.
import { logFreqs } from "../biquad";
import { fft } from "../fir";

/** The frequency grid every response is given on (log spaced). */
export const RESPONSE_FREQS = logFreqs(240, 20, 20000);

/** How much of the impulse response is used: long enough for room modes. */
const WINDOW_S = 0.8;
const FADE_OUT_S = 0.15;
const PRE_S = 0.002;
/** Regularisation of the spectral division, relative to the sweep's peak power. */
const REGULARISATION = 1e-5;
const BAND_HI = 21000;

const nextPow2 = (n: number) => {
  let p = 1;
  while (p < n) p *= 2;
  return p;
};

export interface Deconvolution {
  /** the impulse response (circular, length a power of two) */
  ir: Float64Array;
  /** index of the direct sound */
  start: number;
  /** signal to noise ratio of the impulse response, dB */
  snrDb: number;
}

/** The impulse response of the room: recording divided by the sweep in the frequency domain. */
export function deconvolve(
  recording: Float32Array | Float64Array,
  sweep: Float64Array,
  fs: number,
): Deconvolution {
  const n = nextPow2(recording.length + sweep.length);
  const yr = new Float64Array(n);
  const yi = new Float64Array(n);
  const xr = new Float64Array(n);
  const xi = new Float64Array(n);
  yr.set(recording);
  xr.set(sweep);
  fft(yr, yi);
  fft(xr, xi);
  let maxPower = 0;
  for (let k = 0; k <= n / 2; k++)
    maxPower = Math.max(maxPower, xr[k] * xr[k] + xi[k] * xi[k]);
  const eps = maxPower * REGULARISATION;
  for (let k = 0; k < n; k++) {
    const bin = k <= n / 2 ? k : n - k;
    const f = (bin * fs) / n;
    // above the sweep's top a soft (raised cosine) edge; below its bottom the
    // regularisation alone keeps the division quiet - a mask there is zero phase and
    // would ring before the impulse, outside the window, and tilt the bass
    let band = 1;
    if (f > BAND_HI) band = 0;
    else if (f > 20000)
      band = 0.5 + 0.5 * Math.cos((Math.PI * (f - 20000)) / (BAND_HI - 20000));
    const p = xr[k] * xr[k] + xi[k] * xi[k];
    const re = (yr[k] * xr[k] + yi[k] * xi[k]) / (p + eps);
    const im = (yi[k] * xr[k] - yr[k] * xi[k]) / (p + eps);
    yr[k] = re * band;
    yi[k] = im * band;
  }
  fft(yr, yi, true);
  let peak = 0;
  let peakAt = 0;
  for (let i = 0; i < n; i++) {
    const a = Math.abs(yr[i]);
    if (a > peak) {
      peak = a;
      peakAt = i;
    }
  }
  // the direct sound starts a little before the largest sample
  let start = peakAt;
  const back = Math.round(0.005 * fs);
  for (let j = 1; j <= back; j++) {
    const i = (peakAt - j + n) % n;
    if (Math.abs(yr[i]) > peak * 0.1) start = i;
  }
  // noise: well after the room has rung out (distortion lands before the start instead)
  const sigLen = Math.round(0.1 * fs);
  let sig = 0;
  for (let j = 0; j < sigLen; j++) sig += yr[(start + j) % n] ** 2;
  const from = Math.round(1.2 * fs);
  const len = Math.min(Math.round(1.5 * fs), Math.floor(n / 4));
  let noise = 0;
  for (let j = 0; j < len; j++) noise += yr[(start + from + j) % n] ** 2;
  noise = (noise / len) * sigLen;
  const snrDb = 10 * Math.log10(sig / Math.max(noise, 1e-30));
  return { ir: yr, start, snrDb };
}

/** Smoothing width in octaves: fine in the bass, where room modes are, wider above. */
export function smoothingOctaves(f: number): number {
  if (f <= 200) return 1 / 12;
  if (f >= 2000) return 1 / 3;
  const t = Math.log(f / 200) / Math.log(10);
  return 1 / 12 + t * (1 / 3 - 1 / 12);
}

/** dB response on RESPONSE_FREQS of the windowed impulse response from its start. */
export function responseOf(
  ir: Float64Array,
  start: number,
  fs: number,
  freqs: number[] = RESPONSE_FREQS,
): number[] {
  const n = ir.length;
  const pre = Math.round(PRE_S * fs);
  const win = Math.round(WINDOW_S * fs);
  const fade = Math.round(FADE_OUT_S * fs);
  const m = nextPow2(pre + win) * 2;
  const re = new Float64Array(m);
  const im = new Float64Array(m);
  for (let j = 0; j < pre + win; j++) {
    const i = (start - pre + j + n) % n;
    let w = 1;
    if (j < pre) w = 0.5 - 0.5 * Math.cos((Math.PI * j) / pre);
    else if (j >= pre + win - fade)
      w = 0.5 + 0.5 * Math.cos((Math.PI * (j - (pre + win - fade))) / fade);
    re[j] = ir[i] * w;
  }
  fft(re, im);
  const power = new Float64Array(m / 2 + 1);
  for (let k = 0; k <= m / 2; k++) power[k] = re[k] * re[k] + im[k] * im[k];
  const binHz = fs / m;
  return freqs.map((f) => {
    const w = smoothingOctaves(f);
    const lo = Math.max(1, Math.floor((f * Math.pow(2, -w / 2)) / binHz));
    // the band ends at the sweep's top
    const hi = Math.min(
      m / 2,
      Math.ceil(Math.min(f * Math.pow(2, w / 2), 20000) / binHz),
    );
    let sum = 0;
    for (let k = lo; k <= hi; k++) sum += power[k];
    return 10 * Math.log10(Math.max(sum / (hi - lo + 1), 1e-30));
  });
}

export interface RecordingCheck {
  /** recording peak, dBFS */
  peakDb: number;
  clipped: boolean;
}

export function checkRecording(
  recording: Float32Array | Float64Array,
): RecordingCheck {
  let peak = 0;
  for (const v of recording) peak = Math.max(peak, Math.abs(v));
  return {
    peakDb: 20 * Math.log10(Math.max(peak, 1e-9)),
    clipped: peak >= 0.98,
  };
}

export type MeasureProblem = "clipped" | "too_quiet" | "no_signal" | null;

/** What is wrong with a measurement, if anything (an i18n key under spotify.eq.measure.problem). */
export function measureProblem(
  check: RecordingCheck,
  snrDb: number,
): MeasureProblem {
  if (check.clipped) return "clipped";
  if (snrDb < 12) return "no_signal";
  if (snrDb < 25 || check.peakDb < -45) return "too_quiet";
  return null;
}

export interface Analysis {
  response: number[];
  snrDb: number;
  delayS: number;
  check: RecordingCheck;
  problem: MeasureProblem;
}

/** One microphone position: from the recording to its response. */
export function analyse(
  recording: Float32Array | Float64Array,
  sweep: Float64Array,
  fs: number,
): Analysis {
  const d = deconvolve(recording, sweep, fs);
  const check = checkRecording(recording);
  return {
    response: responseOf(d.ir, d.start, fs),
    snrDb: d.snrDb,
    delayS: d.start / fs,
    check,
    problem: measureProblem(check, d.snrDb),
  };
}

/** Several positions averaged by power, as Trueplay does. */
export function powerAverage(responses: number[][]): number[] {
  if (!responses.length) return [];
  return responses[0].map((_, i) => {
    let sum = 0;
    for (const r of responses) sum += Math.pow(10, r[i] / 10);
    return 10 * Math.log10(sum / responses.length);
  });
}

/** The response moved so that its 200 Hz–2 kHz average is 0 dB. */
export function normalise(
  db: number[],
  freqs: number[] = RESPONSE_FREQS,
): number[] {
  const mid = db.filter((_, i) => freqs[i] >= 200 && freqs[i] <= 2000);
  const mean = mid.reduce((s, v) => s + v, 0) / Math.max(mid.length, 1);
  return db.map((v) => v - mean);
}

// ---------- microphone calibration ----------
export type Calibration = [number, number][];

/** A calibration file (UMIK and similar: "frequency dB [phase]" per line, header lines aside). */
export function parseCalibration(text: string): Calibration {
  const points: Calibration = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || /^[*"#a-z]/i.test(line)) continue;
    const nums = line.split(/[\s,;]+/).map(Number);
    if (
      nums.length >= 2 &&
      Number.isFinite(nums[0]) &&
      Number.isFinite(nums[1]) &&
      nums[0] > 0
    ) {
      points.push([nums[0], nums[1]]);
    }
  }
  return points.sort((a, b) => a[0] - b[0]);
}

/** The calibration at a frequency (interpolated on a log axis, the end values beyond). */
export function calibrationAt(cal: Calibration, f: number): number {
  if (!cal.length) return 0;
  if (f <= cal[0][0]) return cal[0][1];
  const last = cal[cal.length - 1];
  if (f >= last[0]) return last[1];
  let i = 1;
  while (cal[i][0] < f) i++;
  const [f0, g0] = cal[i - 1];
  const [f1, g1] = cal[i];
  return (
    g0 +
    ((Math.log(f) - Math.log(f0)) / (Math.log(f1) - Math.log(f0))) * (g1 - g0)
  );
}

/** A response with the microphone's own deviation taken out. */
export const applyCalibration = (
  db: number[],
  cal: Calibration,
  freqs: number[] = RESPONSE_FREQS,
) => db.map((v, i) => v - calibrationAt(cal, freqs[i]));
