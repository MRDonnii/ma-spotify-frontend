// The sounds a taste test plays: the speaker's own DSP with a tone on top. All of them are
// equally loud, and none lifts any note above what the speaker already played, so nothing can
// distort that did not before. Claude AI, 2026-12-20.
import {
  AudioChannel,
  DSPFilterType,
  ParametricEQBandType,
  type DSPConfig,
  type DSPFilter,
  type ParametricEQBand,
  type ParametricEQFilter,
} from "@/plugins/api/interfaces";
import { totalResponse } from "../biquad";
import { engineModel } from "../chain";
import { LEVEL_FREQS, loudnessChange } from "../levelMatch";
import { toParametricEq } from "../maDsp";
import { dspResponse } from "../measure/dspResponse";
import { emptyModel, type EqModel, type EqTaste } from "../model";
import { tasteBands } from "./curve";

const round = (v: number) => Math.round(v * 10) / 10;
/** For what is lost in rounding, and peaks between two points of the curve. */
const MARGIN = 0.3;
/** What the test may try, a little inside what a taste can be. */
export const TRY_MAX = { bass: 5, treble: 5, warmth: 2.5 } as const;

/** A taste that lies on the speaker already: the test is about the sound without it. */
export interface Worn {
  taste: EqTaste;
  /** how much the EQ was turned down to make room for it, dB */
  room: number;
}
/** The bands that take it out again, exactly: the same ones the other way. */
const undo = (worn?: Worn) =>
  tasteBands(worn?.taste).map((b) => ({ ...b, gain: -b.gain }));

/** A band that is switched off and so never heard. It marks the tone of a test, so another
 *  device does not take a sound of this test for the speaker's own. */
const MARK_HZ = 1234.5;
const MARK_Q = 7.5;
const MARK: ParametricEQBand = {
  frequency: MARK_HZ,
  q: MARK_Q,
  gain: 0,
  type: ParametricEQBandType.PEAK,
  enabled: false,
  channel: AudioChannel.ALL,
};
const isTestTone = (f: DSPFilter) =>
  f.type === DSPFilterType.PARAMETRIC_EQ &&
  (f as ParametricEQFilter).bands.some(
    (b) =>
      !b.enabled &&
      Math.abs(b.frequency - MARK_HZ) < 0.01 &&
      Math.abs(b.q - MARK_Q) < 0.01,
  );
export const isTestSound = (config: DSPConfig) =>
  config.filters.some(isTestTone);
/** What somebody else changed during a test, without the tone of the test. */
export const withoutTestTone = (config: DSPConfig): DSPConfig => ({
  ...config,
  filters: config.filters.filter((f) => !isTestTone(f)),
});

export interface Levels {
  /** how much lower everything plays than before the test, dB (positive) */
  down: number;
  /** the preamp that brings this tone to the common loudness */
  preamp(taste: EqTaste): number;
}

const response = (model: Partial<EqModel>) =>
  totalResponse(engineModel({ ...emptyModel(), ...model }), LEVEL_FREQS, "L");

/** One loudness for every tone of the test, on top of what the speaker plays. */
export function matchLevels(
  config: DSPConfig,
  limit?: number,
  worn?: Worn,
): Levels {
  const without = response({ bands: undo(worn) });
  const base = dspResponse(config, LEVEL_FREQS).db.map(
    (v, i) => v + without[i],
  );
  const before = loudnessChange([base]);
  const measure = (taste: EqTaste) => {
    const tone = response({ taste });
    return {
      peak: Math.max(0, ...tone),
      loud: loudnessChange([base.map((v, i) => v + tone[i])]) - before,
    };
  };
  const ends = (max: number) => [-max, 0, max];
  let down = 0;
  for (const bass of ends(TRY_MAX.bass))
    for (const treble of ends(TRY_MAX.treble))
      for (const warmth of ends(TRY_MAX.warmth)) {
        const m = measure({ bass, treble, warmth, limit });
        down = Math.max(down, m.peak - m.loud);
      }
  down = round(down + MARGIN);
  return {
    down,
    preamp: (taste) =>
      round(-measure({ ...taste, limit }).loud - down + (worn?.room ?? 0)),
  };
}

/** The speaker's DSP with a tone on top. Its own filters stay exactly as they are; with DSP
 *  off none of them is heard, so then they stay silent here too. */
export function variantDsp(
  config: DSPConfig,
  taste: EqTaste,
  levels: Levels,
  limit?: number,
  worn?: Worn,
): DSPConfig {
  const tone = toParametricEq({
    ...emptyModel(),
    bands: undo(worn),
    taste: { ...taste, limit },
    preamp: levels.preamp(taste),
  });
  const own = config.enabled
    ? config.filters
    : config.filters.map((f) =>
        f.type === DSPFilterType.SAFETY_LIMITER ? f : { ...f, enabled: false },
      );
  // ahead of the filters that only protect, so these still have the last word
  const protects = own.findIndex(
    (f) => f.type === DSPFilterType.SAFETY_LIMITER,
  );
  const at = protects < 0 ? own.length : protects;
  return {
    ...config,
    ...(config.enabled ? {} : { input_gain: 0, output_gain: 0 }),
    enabled: true,
    preset_id: null,
    filters: [
      ...own.slice(0, at),
      { ...tone, bands: [...tone.bands, MARK] },
      ...own.slice(at),
    ],
  };
}
