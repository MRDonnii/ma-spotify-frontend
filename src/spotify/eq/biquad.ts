// Filter math of the equalizer: RBJ Audio EQ Cookbook biquads, exactly as Music Assistant's
// server builds its parametric_eq (music_assistant/helpers/dsp.py), so the curve on screen is
// what plays. Ported from the user's own desktop EQ (Claude AI, 2026-11-22).
import {
  onEar,
  type EqBand,
  type EqEar,
  type EqModel,
  type GraphicPoint,
} from "./model";

export const SAMPLE_RATE = 48000;

/** Low/high cut steepness choices: Butterworth, and Linkwitz-Riley for crossovers. */
export const SLOPES = [12, 24, 36, 48];
export const LR_SLOPES = [12, 24, 48];

export interface Biquad {
  b0: number;
  b1: number;
  b2: number;
  a1: number;
  a2: number;
}

/** Q of each 2nd-order section of a Butterworth filter of the given order (2, 4, 6, 8). */
export function butterworthQs(order: number): number[] {
  const n = Math.max(1, Math.round(order / 2));
  return Array.from(
    { length: n },
    (_, k) => 1 / (2 * Math.cos((Math.PI * (2 * k + 1)) / (4 * n))),
  );
}

const round4 = (v: number) => Math.round(v * 10000) / 10000;

/** The filters that really run for a band: a steep low/high cut is several sections. */
export function expandBand(band: EqBand): EqBand[] {
  const cut = band.type === "HP" || band.type === "LP";
  if (cut && band.lr) {
    // Linkwitz-Riley: two Butterworth filters of half the order in a row (−6 dB at Fc).
    const slope = LR_SLOPES.includes(band.slope ?? 0) ? band.slope! : 24;
    if (slope === 12) return [{ ...band, q: 0.5, slope: 12, lr: undefined }];
    const qs = butterworthQs(slope / 12);
    return [...qs, ...qs].map((q) => ({
      ...band,
      q: round4(q),
      slope: 12,
      lr: undefined,
    }));
  }
  if (cut && (band.slope ?? 12) > 12) {
    return butterworthQs(band.slope! / 6).map((q) => ({
      ...band,
      q: round4(q),
      slope: 12,
    }));
  }
  return [band];
}
export const expandBands = (bands: EqBand[]) => bands.flatMap(expandBand);

/** Normalised (a0 = 1) cookbook coefficients of one section. */
export function coefficients(
  band: Pick<EqBand, "type" | "freq" | "gain" | "q">,
  fs = SAMPLE_RATE,
): Biquad {
  const f = Math.min(Math.max(band.freq, 10), fs / 2 - 1);
  const w0 = (2 * Math.PI * f) / fs;
  const cos = Math.cos(w0);
  const sin = Math.sin(w0);
  const q = Math.max(band.q, 0.05);
  const alpha = sin / (2 * q);
  const A = Math.pow(10, band.gain / 40);
  let b0: number, b1: number, b2: number, a0: number, a1: number, a2: number;
  switch (band.type) {
    case "LSC": {
      const s = 2 * Math.sqrt(A) * alpha;
      b0 = A * (A + 1 - (A - 1) * cos + s);
      b1 = 2 * A * (A - 1 - (A + 1) * cos);
      b2 = A * (A + 1 - (A - 1) * cos - s);
      a0 = A + 1 + (A - 1) * cos + s;
      a1 = -2 * (A - 1 + (A + 1) * cos);
      a2 = A + 1 + (A - 1) * cos - s;
      break;
    }
    case "HSC": {
      const s = 2 * Math.sqrt(A) * alpha;
      b0 = A * (A + 1 + (A - 1) * cos + s);
      b1 = -2 * A * (A - 1 + (A + 1) * cos);
      b2 = A * (A + 1 + (A - 1) * cos - s);
      a0 = A + 1 - (A - 1) * cos + s;
      a1 = 2 * (A - 1 - (A + 1) * cos);
      a2 = A + 1 - (A - 1) * cos - s;
      break;
    }
    case "HP":
      b0 = (1 + cos) / 2;
      b1 = -(1 + cos);
      b2 = (1 + cos) / 2;
      a0 = 1 + alpha;
      a1 = -2 * cos;
      a2 = 1 - alpha;
      break;
    case "LP":
      b0 = (1 - cos) / 2;
      b1 = 1 - cos;
      b2 = (1 - cos) / 2;
      a0 = 1 + alpha;
      a1 = -2 * cos;
      a2 = 1 - alpha;
      break;
    case "NO":
      b0 = 1;
      b1 = -2 * cos;
      b2 = 1;
      a0 = 1 + alpha;
      a1 = -2 * cos;
      a2 = 1 - alpha;
      break;
    case "BP":
      b0 = alpha;
      b1 = 0;
      b2 = -alpha;
      a0 = 1 + alpha;
      a1 = -2 * cos;
      a2 = 1 - alpha;
      break;
    case "AP":
      b0 = 1 - alpha;
      b1 = -2 * cos;
      b2 = 1 + alpha;
      a0 = 1 + alpha;
      a1 = -2 * cos;
      a2 = 1 - alpha;
      break;
    default:
      b0 = 1 + alpha * A;
      b1 = -2 * cos;
      b2 = 1 - alpha * A;
      a0 = 1 + alpha / A;
      a1 = -2 * cos;
      a2 = 1 - alpha / A;
  }
  return {
    b0: b0 / a0,
    b1: b1 / a0,
    b2: b2 / a0,
    a1: a1 / a0,
    a2: a2 / a0,
  };
}

export function magnitudeDb(c: Biquad, freq: number, fs = SAMPLE_RATE): number {
  const w = (2 * Math.PI * freq) / fs;
  const cos1 = Math.cos(w);
  const sin1 = Math.sin(w);
  const cos2 = Math.cos(2 * w);
  const sin2 = Math.sin(2 * w);
  const nr = c.b0 + c.b1 * cos1 + c.b2 * cos2;
  const ni = -(c.b1 * sin1 + c.b2 * sin2);
  const dr = 1 + c.a1 * cos1 + c.a2 * cos2;
  const di = -(c.a1 * sin1 + c.a2 * sin2);
  return 10 * Math.log10((nr * nr + ni * ni) / (dr * dr + di * di));
}

export function bandResponse(band: EqBand, freqs: number[]): number[] {
  const cs = expandBand(band).map((b) => coefficients(b));
  return freqs.map((f) => cs.reduce((sum, c) => sum + magnitudeDb(c, f), 0));
}

// ---------- GraphicEQ ----------
/** The curve between its points: straight lines on a log-frequency axis, the end values beyond. */
export function graphicGain(
  points: GraphicPoint[] | undefined,
  f: number,
): number {
  if (!points?.length) return 0;
  if (f <= points[0][0]) return points[0][1];
  const last = points[points.length - 1];
  if (f >= last[0]) return last[1];
  let i = 1;
  while (points[i][0] < f) i++;
  const [f0, g0] = points[i - 1];
  const [f1, g1] = points[i];
  if (g0 === g1) return g0;
  return (
    g0 +
    ((Math.log(f) - Math.log(f0)) / (Math.log(f1) - Math.log(f0))) * (g1 - g0)
  );
}

export const graphicActive = (model: EqModel) =>
  !!model.graphic?.some((p) => Math.abs(p[1]) > 0.001);

/** "f g; f g" numbers (a comma is a decimal mark only when no period is used). */
export function parseGraphic(text: string): GraphicPoint[] {
  const value = text.includes(".") ? text : text.replace(/,/g, ".");
  const nums = (value.match(/[-+0-9.eE]+/g) ?? []).map(Number);
  const points: GraphicPoint[] = [];
  for (let i = 0; i + 1 < nums.length; i += 2) {
    if (Number.isFinite(nums[i]) && Number.isFinite(nums[i + 1])) {
      points.push([nums[i], nums[i + 1]]);
    }
  }
  return points.sort((a, b) => a[0] - b[0]);
}

/** Two GraphicEQ curves one after the other add up, as one curve on all their points. */
export function addGraphic(
  a: GraphicPoint[] | undefined,
  b: GraphicPoint[],
): GraphicPoint[] {
  if (!a?.length) return b;
  const fs = [...new Set([...a, ...b].map((p) => p[0]))].sort((x, y) => x - y);
  return fs.map((f) => [
    f,
    Math.round((graphicGain(a, f) + graphicGain(b, f)) * 100) / 100,
  ]);
}

/** Preamp of one ear: the common one plus that ear's own. */
export const earPreamp = (model: EqModel, ear: EqEar) =>
  (model.preamp || 0) + (model.earPreamp?.[ear] ?? 0);

/** dB response of the EQ for one ear (bands for both ears count for both). */
export function totalResponse(
  model: EqModel,
  freqs: number[],
  ear: EqEar = "L",
): number[] {
  const out = Array.from({ length: freqs.length }, () => earPreamp(model, ear));
  if (model.graphic?.length) {
    for (let i = 0; i < out.length; i++)
      out[i] += graphicGain(model.graphic, freqs[i]);
  }
  for (const band of model.bands) {
    if (!band.enabled || !onEar(band, ear)) continue;
    const r = bandResponse(band, freqs);
    for (let i = 0; i < out.length; i++) out[i] += r[i];
  }
  return out;
}

export function logFreqs(n = 256, lo = 20, hi = 20000): number[] {
  return Array.from(
    { length: n },
    (_, i) => lo * Math.pow(hi / lo, i / (n - 1)),
  );
}

/** Q from "BW Oct n" exactly as Equalizer APO computes it (at 48 kHz). */
export function bwToQ(bw: number, freq: number, fs = SAMPLE_RATE): number {
  const w = (2 * Math.PI * Math.min(freq, fs / 2 - 1)) / fs;
  return 1 / (2 * Math.sinh((Math.LN2 / 2) * bw * (w / Math.sin(w))));
}

export function formatFreq(f: number): string {
  return f >= 1000
    ? `${Number((f / 1000).toFixed(f >= 10000 ? 1 : 2))} kHz`
    : `${Math.round(f)} Hz`;
}
