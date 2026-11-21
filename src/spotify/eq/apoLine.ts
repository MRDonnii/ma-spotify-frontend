// Small fixes for Music Assistant's own APO import (components/dsp/DSPParametricEQ.vue):
// Equalizer APO writes shelves with Q as LSC/HSC, and low/high cuts and notches without a gain,
// which that importer's pattern requires. Claude AI, 2026-11-22.
import { ParametricEQBandType } from "@/plugins/api/interfaces";

/** Extra APO filter names for MA's importer: shelves given with centre frequency and Q. */
export const APO_EXTRA_TYPES: Record<string, ParametricEQBandType> = {
  LSC: ParametricEQBandType.LOW_SHELF,
  HSC: ParametricEQBandType.HIGH_SHELF,
};

/** A "Filter:" line with "Gain 0 dB" added where APO leaves the gain out (HPQ, LPQ, NO …). */
export function withApoGain(line: string): string {
  if (!/^\s*Filter/i.test(line) || /\bGain\b/i.test(line)) return line;
  return line.replace(/(\bHz)\s+(Q\b|BW\b)/i, "$1 Gain 0 dB $2");
}
