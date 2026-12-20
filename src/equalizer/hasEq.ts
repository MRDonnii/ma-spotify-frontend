// On its own, so the player's EQ button does not load the whole equalizer. Claude AI, 2026-12-20.
import {
  DSPFilterType,
  ParametricEQBandType,
  type DSPConfig,
} from "@/plugins/api/interfaces";

/** Whether a speaker's DSP holds an EQ that changes the sound. */
export function hasEq(config: DSPConfig): boolean {
  return (
    config.enabled &&
    config.filters.some((f) => {
      if (!f.enabled) return false;
      if (f.type === DSPFilterType.PARAMETRIC_EQ)
        return f.bands.some(
          (b) => b.enabled && (b.gain !== 0 || !GAIN_TYPES.has(b.type)),
        );
      if (f.type === DSPFilterType.TONE_CONTROL)
        return !!(f.bass_level || f.mid_level || f.treble_level);
      return f.type === DSPFilterType.CONVOLUTION && !!f.ir_id;
    })
  );
}
/** Band types that do nothing at 0 dB. */
const GAIN_TYPES = new Set<ParametricEQBandType>([
  ParametricEQBandType.PEAK,
  ParametricEQBandType.LOW_SHELF,
  ParametricEQBandType.HIGH_SHELF,
]);
