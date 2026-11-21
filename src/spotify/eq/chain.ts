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
} from "./model";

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

/** The model the engine plays: steep cuts as sections, loudness as two shelves (with the
 *  preamp lowered by the loudness amount), switched-off bands left out. */
export function engineModel(model: EqModel, offset = 0): EqModel {
  const loud = loudnessBands(model.loudness ?? 0);
  return {
    ...model,
    preamp:
      (model.preamp || 0) - (loud.length ? (model.loudness ?? 0) : 0) + offset,
    bands: expandBands([...model.bands, ...loud]).filter((b) => b.enabled),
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

/** The loudest point of the chain, of either ear when left and right differ. */
export function chainPeak(model: EqModel, freqs = CHAIN_FREQS): number {
  return Math.max(
    ...chainResponse(model, freqs, "L"),
    ...(usesEars(model) ? chainResponse(model, freqs, "R") : []),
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
