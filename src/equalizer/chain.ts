// What really plays: the EQ plus loudness, the headroom it leaves, and the preamp that keeps it
// from clipping ("Auto") or in balance (a boost lowers the floor). Ported from the user's own
// desktop EQ (Claude AI, 2026-11-22).
import { expandBands, logFreqs, totalResponse } from "./biquad";
import {
  newBand,
  usesEars,
  type EqBand,
  type EqEar,
  type EqModel,
  type EqTone,
} from "./model";
import { tasteBands } from "./taste/curve";

export const CHAIN_FREQS = logFreqs(240);
/** A boosted signal can peak a little higher between samples than the curve shows. */
export const SAFETY_MARGIN = 0.5;

/** Gentle bass/treble lift for low volume (amount 0–10 dB). */
export function loudnessBands(amount: number): EqBand[] {
  if (!amount) return [];
  return [
    { ...newBand(100, "LSC"), gain: amount, q: 0.7 },
    { ...newBand(10000, "HSC"), gain: amount / 2, q: 0.7 },
  ];
}

const TONE_BASS_HZ = 80;
const TONE_TREBLE_HZ = 8000;
const TONE_Q = 0.7;

/** Bass and treble as shelves. With a known lower limit they work where the speaker plays, and
 *  the bass is lifted above the limit only: a second shelf takes the lift back further down,
 *  where the speaker could only strain. */
export function toneBands(tone?: EqTone): EqBand[] {
  if (!tone) return [];
  const shelf = (freq: number, type: "LSC" | "HSC", gain: number): EqBand => ({
    ...newBand(Math.round(freq), type),
    gain,
    q: TONE_Q,
  });
  const out: EqBand[] = [];
  if (tone.bass) {
    const limit = tone.limit ?? 0;
    out.push(shelf(Math.max(TONE_BASS_HZ, limit * 1.6), "LSC", tone.bass));
    if (tone.bass > 0 && limit > 25)
      out.push(shelf(limit * 0.7, "LSC", -tone.bass));
  }
  if (tone.treble) out.push(shelf(TONE_TREBLE_HZ, "HSC", tone.treble));
  return out;
}

/** The model the engine plays: steep cuts as sections, loudness as two shelves (with the
 *  preamp lowered by the loudness amount), switched-off bands left out. */
export function engineModel(model: EqModel, offset = 0): EqModel {
  const loud = loudnessBands(model.loudness ?? 0);
  return {
    ...model,
    preamp:
      (model.preamp || 0) - (loud.length ? (model.loudness ?? 0) : 0) + offset,
    bands: expandBands([
      ...model.bands,
      ...loud,
      ...toneBands(model.tone),
      ...tasteBands(model.taste),
    ]).filter((b) => b.enabled),
  };
}

/** dB response of everything that plays; a switched-off EQ plays flat. */
export function chainResponse(
  model: EqModel,
  freqs = CHAIN_FREQS,
  ear: EqEar = "L",
): number[] {
  if (!model.enabled) return freqs.map(() => 0);
  return totalResponse(engineModel(model), freqs, ear);
}

/** Extra frequencies where narrow peaks or sub-20 Hz shelves can crest between grid points,
 *  plus the extra peak gain that stereo widening > 1 adds (`extrastereo=m=width`). */
function peakFreqs(model: EqModel, base: number[]): number[] {
  if (base !== CHAIN_FREQS) return base;
  const extra = new Set<number>([10, 14, 18, ...base]);
  for (const b of engineModel(model).bands) {
    if (!b.enabled) continue;
    const f = b.freq;
    const span = f / Math.max(1, (b.q || 1) * 2);
    for (const c of [f, f - span * 0.5, f + span * 0.5]) {
      if (c >= 5 && c <= 22000) extra.add(c);
    }
  }
  return [...extra].sort((a, b) => a - b);
}

function widthGainDb(model: EqModel): number {
  const fx = model.effects;
  if (!fx?.manage || !(fx.width > 1)) return 0;
  return 20 * Math.log10((1 + fx.width) / 2);
}

/** The loudest point of the chain, of either ear when left and right differ. */
export function chainPeak(model: EqModel, freqs = CHAIN_FREQS): number {
  if (!model.enabled) return 0;
  const grid = peakFreqs(model, freqs);
  return (
    Math.max(
      ...chainResponse(model, grid, "L"),
      ...(usesEars(model) ? chainResponse(model, grid, "R") : []),
    ) + (freqs === CHAIN_FREQS ? widthGainDb(model) : 0)
  );
}

/** How far the floor must go down for this EQ: its highest boost plus the margin. */
export function floorComp(model: EqModel): number {
  const boost = chainPeak({ ...model, preamp: 0, enabled: true });
  return boost > 0.05 ? Math.ceil((boost + SAFETY_MARGIN) * 10 - 1e-6) / 10 : 0;
}

/** Your own floor on top of the balance (≤ 0): what is left of the preamp after compensation. */
export const floorBase = (model: EqModel) =>
  Math.min(0, Math.round(((model.preamp || 0) + floorComp(model)) * 10) / 10);

/** The preamp that keeps the EQ in balance: your own floor minus the highest boost. */
export const balancedPreamp = (model: EqModel, base = 0) =>
  Math.round((Math.min(0, base) - floorComp(model)) * 10) / 10 || 0;

/** "Auto": the preamp that puts the loudest point at −0.5 dB, or 0 dB when nothing is boosted. */
export function safePreamp(model: EqModel, margin = SAFETY_MARGIN): number {
  const boost = chainPeak({ ...model, preamp: 0, enabled: true });
  if (boost <= 0.05) return 0;
  const peak = chainPeak({ ...model, enabled: true });
  return (
    Math.min(
      0,
      Math.floor(((model.preamp || 0) - peak - margin) * 10 + 1e-6) / 10,
    ) || 0
  );
}

export type HeadroomKind = "off" | "ok" | "clips";

/** For the headroom badge: the loudest point and whether it clips. */
export function headroomInfo(model: EqModel): {
  kind: HeadroomKind;
  peak: number;
} {
  if (!model.enabled) return { kind: "off", peak: 0 };
  const peak = chainPeak(model);
  return { kind: peak <= 0.05 ? "ok" : "clips", peak };
}
