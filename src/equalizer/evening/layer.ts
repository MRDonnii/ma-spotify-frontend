// Evening mode as filters at the end of a speaker's DSP: less deep bass, a softer treble and a
// compressor. Everything the speaker plays otherwise is left in front of them untouched, and
// what is needed to take them off again is in the filters themselves. So whoever switches it
// off, on whichever device or after however long, gives the speaker exactly the DSP it had.
// Claude AI, 2026-12-20.
import {
  AudioChannel,
  DSPFilterType,
  ParametricEQBandType,
  type CompressorFilter,
  type DSPConfig,
  type DSPFilter,
  type ParametricEQBand,
  type ParametricEQFilter,
} from "@/plugins/api/interfaces";
import {
  appendBeforeLimiter,
  ensureSafetyLimiter,
  isDefaultSafetyLimiter,
} from "../limiter";

export const STRENGTHS = ["gentle", "medium", "strong"] as const;
export type Strength = (typeof STRENGTHS)[number];

export interface EveningSound {
  strength: Strength;
  /** how much the deep bass is turned down, dB (negative) */
  bass: number;
  /** the treble, dB (0 = as it is) */
  treble: number;
  /** quieter peaks */
  compressor: boolean;
  /** the loudest the speaker may play, percent of its own volume; null = no limit */
  maxVolume: number | null;
}

export const BASS_RANGE = { min: -15, max: -2 } as const;
export const TREBLE_RANGE = { min: -6, max: 0 } as const;
export const MAX_VOLUME_RANGE = { min: 10, max: 95 } as const;

export const SOUNDS: Record<Strength, Pick<EveningSound, "bass" | "treble">> = {
  gentle: { bass: -4, treble: 0 },
  medium: { bass: -8, treble: -1 },
  strong: { bass: -12, treble: -2 },
};
export const DEFAULT_SOUND: EveningSound = {
  strength: "medium",
  ...SOUNDS.medium,
  compressor: true,
  maxVolume: null,
};

/** An exact frequency nobody sets by hand: it is how the layer is known again. */
const MARK_HZ = 97.13;
const MARK_RELEASE = 251;
const TREBLE_HZ = 6000;
const SHELF_Q = 0.7;
/** No make-up gain: nothing plays louder than it did, so nothing can clip. */
const COMPRESSORS: Record<
  Strength,
  Pick<CompressorFilter, "threshold" | "ratio">
> = {
  gentle: { threshold: -16, ratio: 2 },
  medium: { threshold: -20, ratio: 2.5 },
  strong: { threshold: -24, ratio: 3 },
};

// ---------- what the speaker had, when its DSP was off ----------
/** With DSP off nothing of it plays. It has to be on for the evening filters, so its own are
 *  switched off meanwhile, and how they were is kept in bands that do nothing: the first two
 *  hold the gains, then one per filter (1 = was switched on). */
const note = (gain: number): ParametricEQBand => ({
  frequency: MARK_HZ,
  q: 1,
  gain,
  type: ParametricEQBandType.PEAK,
  enabled: false,
  channel: AudioChannel.ALL,
});

const shelf = (
  frequency: number,
  gain: number,
  type: ParametricEQBandType,
): ParametricEQBand => ({
  frequency,
  q: SHELF_Q,
  gain,
  type,
  enabled: true,
  channel: AudioChannel.ALL,
});

function eveningEq(
  sound: EveningSound,
  notes: ParametricEQBand[],
): ParametricEQFilter {
  return {
    type: DSPFilterType.PARAMETRIC_EQ,
    enabled: true,
    preamp: 0,
    per_channel_preamp: {},
    bands: [
      shelf(MARK_HZ, sound.bass, ParametricEQBandType.LOW_SHELF),
      ...(sound.treble
        ? [shelf(TREBLE_HZ, sound.treble, ParametricEQBandType.HIGH_SHELF)]
        : []),
      ...notes,
    ],
  };
}

const isEveningEq = (f: DSPFilter): f is ParametricEQFilter =>
  f.type === DSPFilterType.PARAMETRIC_EQ &&
  f.bands[0]?.type === ParametricEQBandType.LOW_SHELF &&
  Math.abs(f.bands[0].frequency - MARK_HZ) < 0.001;
const isEveningCompressor = (f: DSPFilter) =>
  f.type === DSPFilterType.COMPRESSOR && f.release === MARK_RELEASE;
const isEveningFilter = (f: DSPFilter) =>
  isEveningEq(f) || isEveningCompressor(f);

/** Whether a speaker plays in evening mode. */
export const isEvening = (config: DSPConfig) =>
  config.enabled && config.filters.some((f) => isEveningEq(f) && f.enabled);

/** Whether evening mode is only switched off for a moment, while something is measured or
 *  compared. */
export const isPaused = (config: DSPConfig) =>
  config.enabled && config.filters.some((f) => isEveningEq(f) && !f.enabled);

/** A sound to compare on a speaker that has `had`: its evening mode stays in it, switched off,
 *  so another device sees that it comes back. */
export const withPaused = (config: DSPConfig, had: DSPConfig): DSPConfig =>
  isEvening(had)
    ? {
        ...config,
        filters: [
          ...config.filters,
          ...had.filters
            .filter(isEveningFilter)
            .map((f) => ({ ...f, enabled: false })),
        ],
      }
    : config;

/** The speaker's DSP without evening mode: as it was, switched on or off. */
export function withoutEvening(config: DSPConfig): DSPConfig {
  const eq = config.filters.find(isEveningEq);
  if (!eq) {
    // an older app puts its EQ in the place of the evening one and leaves the compressor
    const hadComp = config.filters.some(isEveningCompressor);
    let filters = config.filters.filter((f) => !isEveningCompressor(f));
    if (hadComp && isDefaultSafetyLimiter(filters[filters.length - 1])) {
      filters = filters.slice(0, -1);
    }
    return filters.length === config.filters.length
      ? config
      : { ...config, filters };
  }
  let own = config.filters.filter((f) => !isEveningFilter(f));
  const notes = eq.bands.filter((b) => !b.enabled).map((b) => b.gain);
  if (notes.length === 1 && isDefaultSafetyLimiter(own[own.length - 1])) {
    return { ...config, filters: own.slice(0, -1) };
  }
  if (
    notes.length === own.length + 1 &&
    notes.length >= 2 &&
    isDefaultSafetyLimiter(own[own.length - 1])
  ) {
    own = own.slice(0, -1);
  }
  // a filter added or removed meanwhile: the notes no longer say which is which
  if (notes.length !== own.length + 2) return { ...config, filters: own };
  return {
    ...config,
    enabled: false,
    input_gain: notes[0],
    output_gain: notes[1],
    filters: own.map((f, i) => ({ ...f, enabled: notes[i + 2] > 0.5 })),
  };
}

/** The speaker's DSP with evening mode on top, in place of one it may have already. */
export function withEvening(config: DSPConfig, sound: EveningSound): DSPConfig {
  const normal = withoutEvening(config);
  const base = normal.enabled ? normal : silentDsp(normal);
  const lim = ensureSafetyLimiter(base.filters);
  const notes = normal.enabled
    ? lim.added
      ? [note(1)]
      : []
    : [
        note(normal.input_gain || 0),
        note(normal.output_gain || 0),
        ...normal.filters.map((f) => note(f.enabled ? 1 : 0)),
      ];
  const layer: DSPFilter[] = [eveningEq(sound, notes)];
  if (sound.compressor)
    layer.push({
      type: DSPFilterType.COMPRESSOR,
      enabled: true,
      ...COMPRESSORS[sound.strength],
      attack: 10,
      release: MARK_RELEASE,
      knee: 9,
      makeup: 0,
    });
  return {
    ...base,
    enabled: true,
    preset_id: null,
    filters: appendBeforeLimiter(lim.filters, layer),
  };
}

/** A DSP that is on but does nothing, like one that is off, while keeping any Safety Limiter. */
const silentDsp = (config: DSPConfig): DSPConfig => ({
  ...config,
  input_gain: 0,
  output_gain: 0,
  filters: config.filters.map((f) =>
    f.type === DSPFilterType.SAFETY_LIMITER ? f : { ...f, enabled: false },
  ),
});

/** The normal sound as a DSP preset. Applying one always switches DSP on, so for a speaker
 *  whose DSP is off it holds its filters switched off: that sounds the same. */
export const normalForPreset = (config: DSPConfig): DSPConfig => {
  const normal = withoutEvening(config);
  return {
    ...(normal.enabled ? normal : silentDsp(normal)),
    enabled: true,
    preset_id: null,
  };
};

/** Changes a speaker's normal DSP and keeps evening mode on top if it is on. */
export function mapNormal(
  config: DSPConfig,
  change: (normal: DSPConfig) => DSPConfig,
): DSPConfig {
  const sound = soundOf(config);
  const next = change(withoutEvening(config));
  return sound ? withEvening(next, sound) : next;
}

/** The evening sound a speaker plays now, read from its DSP; the volume limit is not in it. */
export function soundOf(config: DSPConfig): EveningSound | null {
  const eq = config.filters.find(isEveningEq);
  if (!eq || !config.enabled || !eq.enabled) return null;
  const compressor = config.filters.find(isEveningCompressor) as
    CompressorFilter | undefined;
  const strength =
    STRENGTHS.find((s) =>
      compressor
        ? COMPRESSORS[s].threshold === compressor.threshold
        : SOUNDS[s].bass === eq.bands[0].gain,
    ) ?? "medium";
  return {
    strength,
    bass: eq.bands[0].gain,
    treble:
      eq.bands.find(
        (b) => b.enabled && b.type === ParametricEQBandType.HIGH_SHELF,
      )?.gain ?? 0,
    compressor: !!compressor?.enabled,
    maxVolume: null,
  };
}
