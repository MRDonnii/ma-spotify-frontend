// What a speaker's current DSP does to the measurement sweep, so it can be taken out of the
// result again. Filters that cannot be modelled here (convolution, dynamics, crossfeed …) make
// the measurement ask to switch DSP off for a moment instead. Claude AI, 2026-11-22.
import {
  DSPFilterType,
  HighLowPassMode,
  type DSPConfig,
} from "@/plugins/api/interfaces";
import { bandResponse, totalResponse } from "../biquad";
import { fromParametricEq } from "../maDsp";
import { newBand } from "../model";

/** Filters that do nothing to the shape of the response (level only). */
const LEVEL_ONLY = new Set<DSPFilterType>([
  DSPFilterType.GAIN,
  DSPFilterType.BALANCE,
]);

export interface DspResponse {
  db: number[];
  /** filter types that cannot be modelled (DSP must be off while measuring) */
  unknown: DSPFilterType[];
}

const powerMean = (a: number, b: number) =>
  10 * Math.log10((Math.pow(10, a / 10) + Math.pow(10, b / 10)) / 2);

/** The response of a speaker's DSP chain on `freqs` (both channels averaged, as one
 *  microphone hears them). */
export function dspResponse(config: DSPConfig, freqs: number[]): DspResponse {
  const db = freqs.map(() => 0);
  const unknown: DSPFilterType[] = [];
  if (!config.enabled) return { db, unknown };
  const add = (r: number[]) => r.forEach((v, i) => (db[i] += v));
  for (const f of config.filters) {
    if (!f.enabled || LEVEL_ONLY.has(f.type)) continue;
    if (f.type === DSPFilterType.PARAMETRIC_EQ) {
      const model = { ...fromParametricEq(f), preamp: 0, earPreamp: undefined };
      const l = totalResponse(model, freqs, "L");
      const r = totalResponse(model, freqs, "R");
      add(l.map((v, i) => powerMean(v, r[i])));
    } else if (f.type === DSPFilterType.TONE_CONTROL) {
      // ffmpeg's equalizer with a bandwidth in Hz is a cookbook peak with Q = f / width
      for (const [freq, width, gain] of [
        [100, 200, f.bass_level],
        [900, 1800, f.mid_level],
        [9000, 18000, f.treble_level],
      ]) {
        if (gain)
          add(bandResponse({ ...newBand(freq), gain, q: freq / width }, freqs));
      }
    } else if (f.type === DSPFilterType.HIGH_LOW_PASS) {
      const type = f.mode === HighLowPassMode.HIGH_PASS ? "HP" : "LP";
      add(
        bandResponse({ ...newBand(f.frequency, type), slope: f.slope }, freqs),
      );
    } else if (!unknown.includes(f.type)) {
      unknown.push(f.type);
    }
  }
  return { db, unknown };
}
