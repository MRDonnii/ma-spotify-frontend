// Room measurement analysis: deconvolution of the recorded sweep into the impulse response
// (its start is found, so the speaker's unknown delay does not matter), the frequency response
// with fractional-octave smoothing, quality checks, averaging of several microphone positions
// and the microphone calibration file. Claude AI, 2026-11-22.
import { logFreqs } from "../biquad";
import { fft } from "../fir";
import type { Decay } from "../roomplan/decay";

/** The frequency grid every response is given on (log spaced). */
export const RESPONSE_FREQS = logFreqs(240, 20, 20000);

/** How much of the impulse response is used: long enough for room modes. */
const WINDOW_S = 0.8;
const FADE_OUT_S = 0.15;
/** The window opens this long before the loudest arrival: a softer speaker may be ahead of it,
 *  and two clocks that differ, or a player that stumbles, put the low notes a little earlier
 *  than the high ones. The speaker's distortion lands much earlier still (0.9 s). */
const PRE_S = 0.15;
const FADE_IN_S = 0.02;
/** From here after the start the room has rung out. */
const NOISE_AT_S = 1.3;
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
  // noise: well after the room has rung out (distortion lands before the start instead).
  // Both without the lowest notes: traffic there does not drown the sweep
  const heard = (from: number, length: number, fade: number) => {
    const { power, binHz } = spectrumOf(yr, from, length, fade, fade, fs);
    let sum = 0;
    for (let k = Math.ceil(SNR_RANGE[0] / binHz); k < power.length; k++)
      if (k * binHz <= SNR_RANGE[1]) sum += power[k];
    return sum * binHz;
  };
  const sigLen = Math.round(0.1 * fs);
  const len = Math.min(Math.round(1.5 * fs), Math.floor(n / 4));
  const fade = Math.round(0.2 * fs);
  const sig = heard(start, sigLen, 0);
  // a faded end holds 3/8 of its noise
  const noise =
    (heard(start + Math.round(1.2 * fs), len, fade) * sigLen) /
    (len - 1.25 * fade);
  const snrDb = 10 * Math.log10(sig / Math.max(noise, 1e-30));
  return { ir: yr, start, snrDb };
}

const SNR_RANGE: [number, number] = [100, 10000];

/** The power spectrum of a part of the impulse response, its ends faded (samples). */
function spectrumOf(
  ir: Float64Array,
  from: number,
  length: number,
  fadeIn: number,
  fadeOut: number,
  fs: number,
): { power: Float64Array; binHz: number } {
  const n = ir.length;
  const m = nextPow2(length) * 2;
  const re = new Float64Array(m);
  const im = new Float64Array(m);
  for (let j = 0; j < length; j++) {
    let w = 1;
    if (j < fadeIn) w = 0.5 - 0.5 * Math.cos((Math.PI * j) / fadeIn);
    else if (j >= length - fadeOut)
      w = 0.5 + 0.5 * Math.cos((Math.PI * (j - (length - fadeOut))) / fadeOut);
    re[j] = ir[(((from + j) % n) + n) % n] * w;
  }
  fft(re, im);
  const power = new Float64Array(m / 2 + 1);
  for (let k = 0; k <= m / 2; k++) power[k] = re[k] * re[k] + im[k] * im[k];
  return { power, binHz: fs / m };
}

/** How far back a part of the sweep is looked for. */
const ASTRAY_S = 2.5;
const ASTRAY_RANGE: [number, number] = [40, 10000];
const ASTRAY_OVER_NOISE_DB = 10;
/** More than this and the player did not play on evenly; a good recording has next to none. */
const ASTRAY_DB = 2;

/** How much of the sweep arrived outside the window, ahead of the rest: what was played before
 *  the player stood still, or after it jumped. Given as what the worst octave is short of, dB. */
export function astrayDb(ir: Float64Array, start: number, fs: number): number {
  const part = (fromS: number, lengthS: number) => {
    const { power, binHz } = spectrumOf(
      ir,
      start + Math.round(fromS * fs),
      Math.round(lengthS * fs),
      Math.round(FADE_IN_S * fs),
      Math.round(FADE_IN_S * fs),
      fs,
    );
    return (lo: number) => {
      let sum = 0;
      for (let k = Math.ceil(lo / binHz); k * binHz < lo * 2; k++)
        sum += power[k] ?? 0;
      return sum * binHz;
    };
  };
  const ahead = part(-PRE_S - ASTRAY_S, ASTRAY_S);
  const heard = part(-PRE_S, PRE_S + WINDOW_S);
  const noise = part(NOISE_AT_S, WINDOW_S);
  let worst = 0;
  for (let lo = ASTRAY_RANGE[0]; lo * 2 <= ASTRAY_RANGE[1]; lo *= Math.SQRT2) {
    const still = (noise(lo) * ASTRAY_S) / WINDOW_S;
    const lost = ahead(lo) - still;
    if (lost < still * Math.pow(10, ASTRAY_OVER_NOISE_DB / 10)) continue;
    worst = Math.max(worst, 10 * Math.log10(1 + lost / heard(lo)));
  }
  return worst;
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
  const pre = Math.round(PRE_S * fs);
  const { power, binHz } = spectrumOf(
    ir,
    start - pre,
    pre + Math.round(WINDOW_S * fs),
    Math.round(FADE_IN_S * fs),
    Math.round(FADE_OUT_S * fs),
    fs,
  );
  return freqs.map((f) => {
    const w = smoothingOctaves(f);
    const lo = Math.max(1, Math.floor((f * Math.pow(2, -w / 2)) / binHz));
    // the band ends at the sweep's top
    const hi = Math.min(
      power.length - 1,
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

export type MeasureProblem =
  | "clipped"
  | "too_quiet"
  | "noisy"
  | "no_signal"
  | "early_sound"
  | "interrupted"
  | "speech_mic"
  | null;

const BLOCK_S = 0.1;
/** This far over the quiet of the room, and at most this far under the sweep, a sound before
 *  the sweep is more than the room's own noise. */
const EARLY_OVER_FLOOR_DB = 12;
const EARLY_UNDER_SWEEP_DB = 25;

/** Whether something else was heard before the sweep started (`startS` into the recording):
 *  the chime of a speaker whose session had ended, usually. */
export function soundBeforeSweep(
  recording: Float32Array | Float64Array,
  startS: number,
  sweepS: number,
  fs: number,
): boolean {
  const block = Math.round(BLOCK_S * fs);
  const level = (from: number, to: number) => {
    const out: number[] = [];
    for (let at = from; at + block <= to; at += block) {
      let sum = 0;
      for (let i = at; i < at + block; i++) sum += recording[i] ** 2;
      out.push(10 * Math.log10(sum / block + 1e-12));
    }
    return out.sort((a, b) => a - b);
  };
  const start = Math.round(startS * fs);
  // a little before the sweep itself, whose start is only known to a few milliseconds
  const before = level(0, Math.min(start - block, recording.length));
  const during = level(
    start,
    Math.min(start + Math.round(sweepS * fs), recording.length),
  );
  if (before.length < 5 || !during.length) return false;
  const loudest = before[before.length - 1];
  const floor = before[Math.floor(before.length / 5)];
  const sweep = during[Math.floor(during.length / 2)];
  return (
    loudest > floor + EARLY_OVER_FLOOR_DB &&
    loudest > sweep - EARLY_UNDER_SWEEP_DB
  );
}

/** The treble a microphone that is made for speech leaves out altogether, against the notes it
 *  does hear. Such a one (a headset's, or a car's over Bluetooth) takes 8,000 or 16,000 samples a
 *  second, so above 4 or 8 kHz there is nothing at all, not even noise. */
const SPEECH_LOST_DB = 50;
export function heardBySpeechMic(
  response: number[],
  freqs: number[] = RESPONSE_FREQS,
): boolean {
  const mean = (lo: number, hi: number) => {
    const at = response.filter((_, i) => freqs[i] >= lo && freqs[i] <= hi);
    return at.reduce((s, v) => s + v, 0) / Math.max(at.length, 1);
  };
  return mean(10000, 14000) < mean(1000, 3000) - SPEECH_LOST_DB;
}

/** What is wrong with a measurement, if anything (an i18n key under equalizer.measure.problem). */
export function measureProblem(
  check: RecordingCheck,
  snrDb: number,
  /** the room's own noise was loud before the sweep */
  noisy = false,
  /** how much of the sweep arrived ahead of the rest, dB (astrayDb) */
  astray = 0,
  /** the microphone hears no treble at all (heardBySpeechMic) */
  speechMic = false,
): MeasureProblem {
  if (check.clipped) return "clipped";
  if (snrDb < 12) return "no_signal";
  if (astray > ASTRAY_DB) return "interrupted";
  if (speechMic) return "speech_mic";
  if (snrDb < 25 || check.peakDb < -45) return noisy ? "noisy" : "too_quiet";
  return null;
}

export interface Analysis {
  response: number[];
  /** how far the response stands above the noise, dB per frequency */
  clear: number[];
  snrDb: number;
  delayS: number;
  check: RecordingCheck;
  problem: MeasureProblem;
  /** something else was heard before the sweep */
  earlySound: boolean;
  /** how long the room rings (roomplan/decay.ts) */
  decay?: Decay;
}

/** A steady level above this before the sweep (dBFS) is a noisy room. */
export const NOISY_DB = -45;

/** The level of the room before the sweep: the quietest half of it. */
export function roomNoiseDb(
  recording: Float32Array | Float64Array,
  startS: number,
  fs: number,
): number {
  const block = Math.round(BLOCK_S * fs);
  const levels: number[] = [];
  const end = Math.min(Math.round(startS * fs) - block, recording.length);
  for (let at = 0; at + block <= end; at += block) {
    let sum = 0;
    for (let i = at; i < at + block; i++) sum += recording[i] ** 2;
    levels.push(10 * Math.log10(sum / block + 1e-12));
  }
  levels.sort((a, b) => a - b);
  return levels[Math.floor(levels.length / 4)] ?? -120;
}

const CLEAR_DB = 10;
/** The range around the midrange that stands clear of the noise; a single poor point (a hole
 *  in the room) does not end it. */
export function trustedRange(
  clear: number[],
  freqs: number[] = RESPONSE_FREQS,
): [number, number] {
  const mid = freqs.findIndex((f) => f >= 500);
  const gap = Math.log2(freqs[1] / freqs[0]);
  const allowed = Math.ceil(1 / 3 / gap);
  const walk = (dir: 1 | -1) => {
    let last = mid;
    for (
      let i = mid, poor = 0;
      i >= 0 && i < freqs.length && poor <= allowed;
      i += dir
    ) {
      if (clear[i] < CLEAR_DB) poor++;
      else {
        poor = 0;
        last = i;
      }
    }
    return Math.round(freqs[last]);
  };
  return [walk(-1), walk(1)];
}

const ODD_RANGE: [number, number] = [100, 4000];
const ODD_DB = 4;
const ODD_TIMES = 1.8;

/** How far each position is from the middle of all of them, over broad bands and at the same
 *  level: what a moved microphone does to single notes does not count. */
export function positionSpread(
  responses: number[][],
  freqs: number[] = RESPONSE_FREQS,
): number[] {
  const broad = responses.map((r) => {
    const level = normalise(r, freqs);
    return freqs.map((f) => {
      const near = level.filter(
        (_, j) => Math.abs(Math.log2(freqs[j] / f)) <= 0.5,
      );
      return near.reduce((s, v) => s + v, 0) / near.length;
    });
  });
  const middle = freqs.map((_, i) => {
    const at = broad.map((r) => r[i]).sort((a, b) => a - b);
    const half = Math.floor(at.length / 2);
    return at.length % 2 ? at[half] : (at[half - 1] + at[half]) / 2;
  });
  const idx = freqs
    .map((f, i) => (f >= ODD_RANGE[0] && f <= ODD_RANGE[1] ? i : -1))
    .filter((i) => i >= 0);
  return broad.map((r) =>
    Math.sqrt(
      idx.reduce((s, i) => s + (r[i] - middle[i]) ** 2, 0) / idx.length,
    ),
  );
}

/** The position that does not fit the others (its index), or null. Needs three or more. */
export function oddPosition(
  responses: number[][],
  freqs: number[] = RESPONSE_FREQS,
): number | null {
  if (responses.length < 3) return null;
  const spread = positionSpread(responses, freqs);
  const worst = spread.indexOf(Math.max(...spread));
  const others = spread.filter((_, i) => i !== worst);
  const typical = others.reduce((s, v) => s + v, 0) / others.length;
  return spread[worst] > ODD_DB && spread[worst] > typical * ODD_TIMES
    ? worst
    : null;
}

/** How good a measurement is, as an i18n key under equalizer.measure.trust. */
export type Trust = "good" | "few" | "uneven" | "noise";
export function trustOf(
  positions: number,
  spreadDb: number,
  trusted: [number, number],
  /** where the speaker stops playing bass: below it there is nothing to hear */
  speakerLimit: number,
): Trust {
  if (trusted[0] > Math.max(80, speakerLimit * 1.2) || trusted[1] < 6000)
    return "noise";
  if (spreadDb > 3) return "uneven";
  return positions < 3 ? "few" : "good";
}

/** One microphone position: from the recording to its response. */
export function analyse(
  recording: Float32Array | Float64Array,
  sweep: Float64Array,
  fs: number,
  /** gets the impulse response, for what else can be read from it */
  also?: (d: Deconvolution) => void,
): Analysis {
  const d = deconvolve(recording, sweep, fs);
  also?.(d);
  const check = checkRecording(recording);
  const response = responseOf(d.ir, d.start, fs);
  // the same window once the room has rung out holds only noise
  const noise = responseOf(d.ir, d.start + Math.round(NOISE_AT_S * fs), fs);
  return {
    response,
    clear: response.map((v, i) => v - noise[i]),
    snrDb: d.snrDb,
    delayS: d.start / fs,
    check,
    problem: measureProblem(
      check,
      d.snrDb,
      roomNoiseDb(recording, d.start / fs, fs) > NOISY_DB,
      astrayDb(d.ir, d.start, fs),
      heardBySpeechMic(response),
    ),
    earlySound: soundBeforeSweep(
      recording,
      d.start / fs,
      sweep.length / fs,
      fs,
    ),
  };
}

/** Several positions averaged by power, as Trueplay does. At one level first, or a place close
 *  to the speaker would weigh more than the rest; the average keeps their middle level. */
export function powerAverage(
  responses: number[][],
  freqs: number[] = RESPONSE_FREQS,
): number[] {
  if (!responses.length) return [];
  const levels = responses.map((r) => midLevel(r, freqs));
  const level = levels.reduce((s, v) => s + v, 0) / levels.length;
  return responses[0].map((_, i) => {
    const sum = responses.reduce(
      (s, r, k) => s + Math.pow(10, (r[i] - levels[k] + level) / 10),
      0,
    );
    return 10 * Math.log10(sum / responses.length);
  });
}

const midLevel = (db: number[], freqs: number[]) => {
  const mid = db.filter((_, i) => freqs[i] >= 200 && freqs[i] <= 2000);
  return mid.reduce((s, v) => s + v, 0) / Math.max(mid.length, 1);
};

/** The response moved so that its 200 Hz–2 kHz average is 0 dB. */
export function normalise(
  db: number[],
  freqs: number[] = RESPONSE_FREQS,
): number[] {
  const level = midLevel(db, freqs);
  return db.map((v) => v - level);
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
