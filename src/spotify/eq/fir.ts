// The EQ as an impulse response (FIR) for Music Assistant's convolution filter, for what its
// parametric_eq cannot do: band-pass/all-pass, GraphicEQ, speaker delay and polarity.
// The response is the impulse response of the biquad cascade itself (minimum phase, no added
// latency, as Equalizer APO plays it); a GraphicEQ curve becomes a minimum-phase FIR by
// frequency sampling. Claude AI, 2026-11-22.
import {
  coefficients,
  graphicActive,
  graphicGain,
  SAMPLE_RATE,
} from "./biquad";
import { engineModel } from "./chain";
import { onEar, type EqEar, type EqModel, type GraphicPoint } from "./model";

export const SPEED_OF_SOUND = 343; // m/s at 20 °C
/** The longest delay a speaker distance may ask for. */
export const MAX_DELAY_MS = 50;
const MIN_TAPS = 4096;
const MAX_TAPS = 131072;
/** Where the response counts as rung out (relative to its peak). */
const TAIL_LEVEL = 1e-5;
const GRAPHIC_FFT = 16384;

/** Distances to the speakers (cm): which one to delay, and by how much (ms). */
export function speakerDelay(
  distL: number,
  distR: number,
): { channel: EqEar | null; ms: number } {
  const l = Math.max(0, Number(distL) || 0);
  const r = Math.max(0, Number(distR) || 0);
  if (!l || !r || l === r) return { channel: null, ms: 0 };
  const ms = Math.min(
    MAX_DELAY_MS,
    (Math.abs(l - r) / 100 / SPEED_OF_SOUND) * 1000,
  );
  // the nearer speaker waits for the sound of the farther one
  return { channel: l < r ? "L" : "R", ms: Math.round(ms * 1000) / 1000 };
}

/** Whether the EQ needs the convolution engine instead of MA's parametric_eq. */
export function needsFir(model: EqModel): boolean {
  if (!model.enabled) return false;
  if (
    model.bands.some((b) => b.enabled && (b.type === "BP" || b.type === "AP"))
  ) {
    return true;
  }
  if (graphicActive(model)) return true;
  const s = model.speakers;
  if (s && (s.invertL || s.invertR || speakerDelay(s.distL, s.distR).ms > 0)) {
    return true;
  }
  return false;
}

// ---------- FFT ----------
/** In-place iterative radix-2 FFT; `inverse` scales by 1/n. */
export function fft(re: Float64Array, im: Float64Array, inverse = false): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = ((inverse ? 2 : -2) * Math.PI) / len;
    const wr = Math.cos(ang);
    const wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1;
      let ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const ar = re[i + k + len / 2] * cr - im[i + k + len / 2] * ci;
        const ai = re[i + k + len / 2] * ci + im[i + k + len / 2] * cr;
        re[i + k + len / 2] = re[i + k] - ar;
        im[i + k + len / 2] = im[i + k] - ai;
        re[i + k] += ar;
        im[i + k] += ai;
        const nr = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = nr;
      }
    }
  }
  if (inverse) {
    for (let i = 0; i < n; i++) {
      re[i] /= n;
      im[i] /= n;
    }
  }
}

/** A minimum-phase FIR with the GraphicEQ curve's magnitude (real-cepstrum method). */
export function graphicMinPhase(
  points: GraphicPoint[],
  fs = SAMPLE_RATE,
  n = GRAPHIC_FFT,
): Float64Array {
  const re = new Float64Array(n);
  const im = new Float64Array(n);
  for (let k = 0; k <= n / 2; k++) {
    const f = Math.max((k * fs) / n, 1);
    const lnMag = (graphicGain(points, f) / 20) * Math.LN10;
    re[k] = lnMag;
    if (k > 0 && k < n / 2) re[n - k] = lnMag;
  }
  fft(re, im, true); // real cepstrum
  for (let i = 1; i < n / 2; i++) {
    re[i] *= 2;
    im[i] *= 2;
  }
  for (let i = n / 2 + 1; i < n; i++) {
    re[i] = 0;
    im[i] = 0;
  }
  fft(re, im); // log spectrum of the minimum-phase filter
  for (let k = 0; k < n; k++) {
    const mag = Math.exp(re[k]);
    const ph = im[k];
    re[k] = mag * Math.cos(ph);
    im[k] = mag * Math.sin(ph);
  }
  fft(re, im, true);
  // the energy sits at the start: keep the first half, fade its end
  const half = n / 2;
  const out = new Float64Array(half);
  const fade = half / 8;
  for (let i = 0; i < half; i++) {
    const w =
      i < half - fade
        ? 1
        : 0.5 + 0.5 * Math.cos((Math.PI * (i - (half - fade))) / fade);
    out[i] = re[i] * w;
  }
  return out;
}

/** Runs `x` through one biquad section in place (transposed direct form II, doubles). */
function runBiquad(
  x: Float64Array,
  band: Parameters<typeof coefficients>[0],
  fs: number,
) {
  const c = coefficients(band, fs);
  let z1 = 0;
  let z2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = x[i];
    const y = c.b0 * v + z1;
    z1 = c.b1 * v - c.a1 * y + z2;
    z2 = c.b2 * v - c.a2 * y;
    x[i] = y;
  }
}

export interface FirResult {
  sampleRate: number;
  /** one channel when left and right are the same, else left and right */
  channels: Float32Array[];
  /** dB to give MA's convolution filter: afir normalises the IR (irnorm=1, channels
   *  linked), this puts the designed level back */
  gainDb: number;
}

/** The whole EQ as an impulse response per ear. */
export function buildFir(model: EqModel, fs = SAMPLE_RATE): FirResult {
  const em = engineModel(model);
  const delay = speakerDelay(
    model.speakers?.distL ?? 0,
    model.speakers?.distR ?? 0,
  );
  const delaySamples = Math.round((delay.ms / 1000) * fs);
  const graphic =
    model.graphic?.length && graphicActive(model)
      ? graphicMinPhase(model.graphic, fs)
      : null;
  const ears: EqEar[] = ["L", "R"];
  const raw = ears.map((ear) => {
    const x = new Float64Array(MAX_TAPS);
    if (graphic) x.set(graphic.subarray(0, Math.min(graphic.length, MAX_TAPS)));
    else x[0] = 1;
    const pre =
      Math.pow(10, ((em.preamp || 0) + (em.earPreamp?.[ear] ?? 0)) / 20) *
      ((ear === "L" ? model.speakers?.invertL : model.speakers?.invertR)
        ? -1
        : 1);
    for (let i = 0; i < x.length; i++) x[i] *= pre;
    for (const band of em.bands) {
      if (band.enabled && onEar(band, ear)) runBiquad(x, band, fs);
    }
    return x;
  });
  // length: until both ears have rung out, plus the delay, as a power of two
  let peak = 0;
  for (const x of raw) for (const v of x) peak = Math.max(peak, Math.abs(v));
  let last = 0;
  for (const x of raw) {
    for (let i = x.length - 1; i > last; i--) {
      if (Math.abs(x[i]) > peak * TAIL_LEVEL) {
        last = i;
        break;
      }
    }
  }
  let taps = MIN_TAPS;
  while (taps < last + 1 + delaySamples && taps < MAX_TAPS) taps *= 2;
  const fadeLen = Math.min(taps / 8, 4096);
  const channels = raw.map((x, idx) => {
    const ear = ears[idx];
    const shift = delay.channel === ear ? delaySamples : 0;
    const out = new Float32Array(taps);
    for (let i = 0; i + shift < taps; i++) {
      const from = i;
      const pos = i + shift;
      const w =
        pos < taps - fadeLen
          ? 1
          : 0.5 +
            0.5 * Math.cos((Math.PI * (pos - (taps - fadeLen))) / fadeLen);
      out[pos] = x[from] * w;
    }
    return out;
  });
  const same = channels[0].every((v, i) => v === channels[1][i]);
  const used = same ? [channels[0]] : channels;
  let l1 = 0;
  for (const ch of used) {
    let s = 0;
    for (const v of ch) s += Math.abs(v);
    l1 = Math.max(l1, s);
  }
  return {
    sampleRate: fs,
    channels: used,
    gainDb: l1 > 0 ? Math.round(20 * Math.log10(l1) * 1000) / 1000 : 0,
  };
}

/** dB magnitude of an impulse response at a frequency (for checks and tests). */
export function firMagnitudeDb(
  h: Float32Array | Float64Array,
  f: number,
  fs = SAMPLE_RATE,
) {
  const w = (2 * Math.PI * f) / fs;
  let re = 0;
  let im = 0;
  for (let n = 0; n < h.length; n++) {
    re += h[n] * Math.cos(w * n);
    im -= h[n] * Math.sin(w * n);
  }
  return 10 * Math.log10(re * re + im * im);
}

/** A 32-bit float WAV file of the impulse response. */
export function encodeWav(fir: FirResult): Uint8Array {
  const ch = fir.channels.length;
  const frames = fir.channels[0].length;
  const dataBytes = frames * ch * 4;
  const buf = new ArrayBuffer(58 + dataBytes);
  const v = new DataView(buf);
  const str = (o: number, s: string) => {
    for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i));
  };
  str(0, "RIFF");
  v.setUint32(4, 50 + dataBytes, true);
  str(8, "WAVE");
  str(12, "fmt ");
  v.setUint32(16, 18, true);
  v.setUint16(20, 3, true); // IEEE float
  v.setUint16(22, ch, true);
  v.setUint32(24, fir.sampleRate, true);
  v.setUint32(28, fir.sampleRate * ch * 4, true);
  v.setUint16(32, ch * 4, true);
  v.setUint16(34, 32, true);
  v.setUint16(36, 0, true);
  str(38, "fact");
  v.setUint32(42, 4, true);
  v.setUint32(46, frames, true);
  str(50, "data");
  v.setUint32(54, dataBytes, true);
  let o = 58;
  for (let i = 0; i < frames; i++) {
    for (let c = 0; c < ch; c++) {
      v.setFloat32(o, fir.channels[c][i], true);
      o += 4;
    }
  }
  return new Uint8Array(buf);
}

/** Base64 of bytes (for MA's IR upload). */
export function toBase64(bytes: Uint8Array): string {
  let s = "";
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    s += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return btoa(s);
}

/** A short stable hash of a text (FNV-1a, hex), to name an IR after the EQ it plays. */
export function shortHash(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}
