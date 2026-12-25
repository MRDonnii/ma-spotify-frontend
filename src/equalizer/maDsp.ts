// The equalizer in Music Assistant's DSP terms: to and from MA's parametric_eq, the filters a
// speaker gets, merging them into a speaker's DSP chain without touching its other filters,
// and whether a speaker has the EQ. Claude AI, 2026-11-22.
import { COMPRESSOR_PRESETS } from "@/components/dsp/compressorPresets";
import {
  AudioChannel,
  DSPFilterType,
  ParametricEQBandType,
  type DSPConfig,
  type DSPFilter,
  type ParametricEQBand,
  type ParametricEQFilter,
} from "@/plugins/api/interfaces";
import { butterworthQs } from "./biquad";
import { engineModel } from "./chain";
import { needsFir } from "./fir";
import { ensureSafetyLimiter } from "./limiter";
import {
  DEFAULT_EFFECTS,
  newBand,
  type EqBand,
  type EqBandType,
  type EqEar,
  type EqModel,
} from "./model";

const TO_MA: Partial<Record<EqBandType, ParametricEQBandType>> = {
  PK: ParametricEQBandType.PEAK,
  LSC: ParametricEQBandType.LOW_SHELF,
  HSC: ParametricEQBandType.HIGH_SHELF,
  HP: ParametricEQBandType.HIGH_PASS,
  LP: ParametricEQBandType.LOW_PASS,
  NO: ParametricEQBandType.NOTCH,
};
const FROM_MA: Record<ParametricEQBandType, EqBandType> = {
  [ParametricEQBandType.PEAK]: "PK",
  [ParametricEQBandType.LOW_SHELF]: "LSC",
  [ParametricEQBandType.HIGH_SHELF]: "HSC",
  [ParametricEQBandType.HIGH_PASS]: "HP",
  [ParametricEQBandType.LOW_PASS]: "LP",
  [ParametricEQBandType.NOTCH]: "NO",
};
const EAR_TO_MA: Record<EqEar, AudioChannel> = {
  L: AudioChannel.FL,
  R: AudioChannel.FR,
};

/** Band types MA's parametric_eq plays itself. */
export const nativeBandType = (type: EqBandType) => type in TO_MA;

const round = (v: number, d = 4) => Math.round(v * 10 ** d) / 10 ** d;

/** The EQ as MA's parametric_eq (steep cuts as sections, loudness as shelves). Band-pass,
 *  all-pass, GraphicEQ, delay and polarity are left out: those need the convolution engine. */
export function toParametricEq(model: EqModel): ParametricEQFilter {
  const em = engineModel(model);
  const bands: ParametricEQBand[] = [];
  for (const band of em.bands) {
    const type = TO_MA[band.type];
    if (!type) continue;
    bands.push({
      frequency: round(band.freq, 2),
      q: round(band.q),
      gain:
        band.type === "PK" || band.type === "LSC" || band.type === "HSC"
          ? round(band.gain, 2)
          : 0,
      type,
      enabled: true,
      channel: band.channel ? EAR_TO_MA[band.channel] : AudioChannel.ALL,
    });
  }
  const perChannel: Partial<Record<AudioChannel, number>> = {};
  if (model.earPreamp?.L)
    perChannel[AudioChannel.FL] = round(model.earPreamp.L, 2);
  if (model.earPreamp?.R)
    perChannel[AudioChannel.FR] = round(model.earPreamp.R, 2);
  return {
    type: DSPFilterType.PARAMETRIC_EQ,
    enabled: model.enabled,
    preamp: round(em.preamp, 2),
    per_channel_preamp: perChannel,
    bands,
  };
}

const sameNumber = (a: number, b: number, tol = 0.002) =>
  Math.abs(a - b) <= tol;

/** Consecutive cut sections that together are one steep Butterworth or Linkwitz-Riley cut. */
function collapseCuts(bands: EqBand[]): EqBand[] {
  const out: EqBand[] = [];
  for (let i = 0; i < bands.length; i++) {
    const b = bands[i];
    if ((b.type === "HP" || b.type === "LP") && b.enabled) {
      const run = [b];
      for (let j = i + 1; j < bands.length; j++) {
        const n = bands[j];
        if (
          n.type !== b.type ||
          !n.enabled ||
          n.channel !== b.channel ||
          !sameNumber(n.freq, b.freq, 0.01)
        )
          break;
        run.push(n);
      }
      const qs = run.map((x) => x.q);
      const matches = (want: number[]) =>
        want.length <= qs.length && want.every((q, k) => sameNumber(q, qs[k]));
      let found: { take: number; slope: number; lr?: boolean } | null = null;
      for (const slope of [48, 36, 24]) {
        const bw = butterworthQs(slope / 6);
        const lr = slope === 36 ? null : butterworthQs(slope / 12);
        if (lr && matches([...lr, ...lr])) {
          found = { take: lr.length * 2, slope, lr: true };
          break;
        }
        if (matches(bw)) {
          found = { take: bw.length, slope };
          break;
        }
      }
      if (!found && sameNumber(qs[0], 0.5))
        found = { take: 1, slope: 12, lr: true };
      if (found) {
        out.push({
          ...b,
          q: found.lr ? Math.SQRT1_2 : Math.SQRT1_2,
          slope: found.slope,
          ...(found.lr ? { lr: true } : {}),
        });
        if (found.slope === 12 && !found.lr) delete out[out.length - 1].slope;
        i += found.take - 1;
        continue;
      }
    }
    out.push(b);
  }
  return out;
}

/** A speaker's parametric_eq as an EQ model, so nothing of an existing EQ is lost. */
export function fromParametricEq(filter: ParametricEQFilter): EqModel {
  const bands: EqBand[] = (filter.bands ?? []).map((b) => {
    const type = FROM_MA[b.type] ?? "PK";
    return {
      ...newBand(b.frequency, type),
      enabled: b.enabled !== false,
      gain: Number(b.gain) || 0,
      q: Number(b.q) || Math.SQRT1_2,
      ...(b.channel === AudioChannel.FL ? { channel: "L" as const } : {}),
      ...(b.channel === AudioChannel.FR ? { channel: "R" as const } : {}),
    };
  });
  const ear: Partial<Record<EqEar, number>> = {};
  const fl = filter.per_channel_preamp?.[AudioChannel.FL];
  const fr = filter.per_channel_preamp?.[AudioChannel.FR];
  if (fl) ear.L = fl;
  if (fr) ear.R = fr;
  return {
    enabled: filter.enabled !== false,
    preamp: Number(filter.preamp) || 0,
    ...(ear.L || ear.R ? { earPreamp: ear } : {}),
    bands: collapseCuts(bands),
  };
}

// ---------- the filters a speaker gets ----------
/** Our impulse responses are named "Equalizer: <name> #<hash>". */
export const IR_PREFIX = "Equalizer: ";
export const OWN_IR_RE = /^Equalizer: .* #[0-9a-f]{8}$/;
/** A speaker FIR (WAV) the user added on the Equalizer page: "Equalizer-FIR: <file>". */
export const USER_FIR_PREFIX = "Equalizer-FIR: ";
export const isUserFirName = (name: string) => name.startsWith(USER_FIR_PREFIX);

/** The user's own FIR next to the EQ, and every IR that is one (to replace the old). */
export interface UserFir {
  filter: DSPFilter | null;
  ids: Set<string>;
}
export const NO_USER_FIR: UserFir = { filter: null, ids: new Set() };

export function userFirFilter(model: EqModel): DSPFilter | null {
  if (!model.fir?.irId) return null;
  return {
    type: DSPFilterType.CONVOLUTION,
    enabled: model.enabled,
    ir_id: model.fir.irId,
    gain: Math.max(-60, Math.min(60, model.fir.gain || 0)),
    per_channel_irs: {},
  };
}

export const irName = (label: string, hash: string) =>
  `${IR_PREFIX}${label.slice(0, 60)} #${hash}`;

export interface FirRef {
  irId: string;
  gainDb: number;
}

/** The EQ filter for a speaker: parametric_eq, or the convolution of the EQ's impulse response. */
export function eqFilter(model: EqModel, fir?: FirRef): DSPFilter {
  if (needsFir(model)) {
    if (!fir) throw new Error("the EQ needs its impulse response");
    return {
      type: DSPFilterType.CONVOLUTION,
      enabled: model.enabled,
      ir_id: fir.irId,
      gain: Math.max(-60, Math.min(60, round(fir.gainDb, 3))),
      per_channel_irs: {},
    };
  }
  return toParametricEq(model);
}

/** The effect filters the EQ manages, each type with its value (null = no filter). */
export function effectFilters(
  model: EqModel,
): Partial<Record<DSPFilterType, DSPFilter | null>> {
  const fx = { ...DEFAULT_EFFECTS, ...model.effects };
  if (!fx.manage) return {};
  const dyn = fx.dynamics;
  return {
    [DSPFilterType.CROSSFEED]: fx.crossfeed.enabled
      ? {
          type: DSPFilterType.CROSSFEED,
          enabled: true,
          strength: fx.crossfeed.strength,
          soundstage: fx.crossfeed.soundstage,
        }
      : null,
    [DSPFilterType.BALANCE]: fx.balance
      ? {
          type: DSPFilterType.BALANCE,
          enabled: true,
          balance: Math.round(fx.balance),
        }
      : null,
    [DSPFilterType.STEREO_WIDTH]:
      fx.width !== 1
        ? { type: DSPFilterType.STEREO_WIDTH, enabled: true, width: fx.width }
        : null,
    [DSPFilterType.COMPRESSOR]:
      dyn === "compressor" || dyn === "night"
        ? {
            type: DSPFilterType.COMPRESSOR,
            enabled: true,
            ...(dyn === "night"
              ? COMPRESSOR_PRESETS.heavy
              : COMPRESSOR_PRESETS.medium),
          }
        : null,
    ...(dyn === "off"
      ? {}
      : {
          [DSPFilterType.SAFETY_LIMITER]: {
            type: DSPFilterType.SAFETY_LIMITER,
            enabled: true,
            ceiling: -1,
          },
        }),
  };
}

/** Where the EQ sits in a speaker's chain: its first parametric_eq and our convolutions. */
export function eqSlot(config: DSPConfig, ownIrIds: Set<string>): number[] {
  const slot: number[] = [];
  let peqSeen = false;
  config.filters.forEach((f, i) => {
    if (f.type === DSPFilterType.PARAMETRIC_EQ && !peqSeen) {
      peqSeen = true;
      slot.push(i);
    } else if (f.type === DSPFilterType.CONVOLUTION && ownIrIds.has(f.ir_id)) {
      slot.push(i);
    }
  });
  return slot;
}

/** The speaker's chain with the EQ (and managed effects) in it, its other filters kept, DSP on. */
export function mergeDsp(
  config: DSPConfig,
  eq: DSPFilter,
  effects: Partial<Record<DSPFilterType, DSPFilter | null>>,
  ownIrIds: Set<string>,
  userFir: UserFir = NO_USER_FIR,
): DSPConfig {
  const slot = new Set(eqSlot(config, ownIrIds));
  const at = slot.size ? Math.min(...slot) : 0;
  const managed = new Set(Object.keys(effects) as DSPFilterType[]);
  const filters: DSPFilter[] = [];
  const pending = new Map(
    Object.entries(effects) as [DSPFilterType, DSPFilter | null][],
  );
  config.filters.forEach((f, i) => {
    if (i === at) filters.push(eq);
    if (slot.has(i)) return;
    if (f.type === DSPFilterType.CONVOLUTION && userFir.ids.has(f.ir_id))
      return;
    if (managed.has(f.type)) {
      // the first filter of a managed type takes the new value, others of that type go
      if (pending.has(f.type)) {
        const next = pending.get(f.type);
        pending.delete(f.type);
        if (next) filters.push(next);
      }
      return;
    }
    filters.push(f);
  });
  if (!config.filters.length || at >= config.filters.length) filters.push(eq);
  for (const next of pending.values()) if (next) filters.push(next);
  // the user's own FIR plays right after the EQ
  if (userFir.filter)
    filters.splice(filters.indexOf(eq) + 1, 0, userFir.filter);
  return {
    ...config,
    enabled: true,
    filters: ensureSafetyLimiter(filters).filters,
    preset_id: null,
  };
}

export type EqStatus = "ok" | "differs" | "missing" | "dsp_off";

const sameBand = (a: ParametricEQBand, b: ParametricEQBand) =>
  a.type === b.type &&
  a.channel === b.channel &&
  a.enabled === b.enabled &&
  sameNumber(a.frequency, b.frequency, 0.05) &&
  sameNumber(a.gain, b.gain, 0.01) &&
  sameNumber(a.q, b.q, 0.001);

function sameFilter(a: DSPFilter, b: DSPFilter): boolean {
  if (a.type !== b.type || a.enabled !== b.enabled) return false;
  if (
    a.type === DSPFilterType.PARAMETRIC_EQ &&
    b.type === DSPFilterType.PARAMETRIC_EQ
  ) {
    const pa = a.per_channel_preamp ?? {};
    const pb = b.per_channel_preamp ?? {};
    return (
      sameNumber(a.preamp ?? 0, b.preamp ?? 0, 0.01) &&
      sameNumber(pa.FL ?? 0, pb.FL ?? 0, 0.01) &&
      sameNumber(pa.FR ?? 0, pb.FR ?? 0, 0.01) &&
      a.bands.filter((x) => x.enabled).length ===
        b.bands.filter((x) => x.enabled).length &&
      a.bands
        .filter((x) => x.enabled)
        .every((x, i) => sameBand(x, b.bands.filter((y) => y.enabled)[i]))
    );
  }
  if (
    a.type === DSPFilterType.CONVOLUTION &&
    b.type === DSPFilterType.CONVOLUTION
  ) {
    return a.ir_id === b.ir_id && sameNumber(a.gain, b.gain, 0.01);
  }
  return JSON.stringify(a) === JSON.stringify(b);
}

/** Whether a speaker plays this EQ (and its managed effects). */
export function eqStatus(
  config: DSPConfig,
  eq: DSPFilter,
  effects: Partial<Record<DSPFilterType, DSPFilter | null>>,
  ownIrIds: Set<string>,
  userFir: UserFir = NO_USER_FIR,
): EqStatus {
  const slot = eqSlot(config, ownIrIds);
  if (!slot.length) return "missing";
  const current = slot.map((i) => config.filters[i]);
  const eqOk = current.length === 1 && sameFilter(current[0], eq);
  const fxOk = (
    Object.entries(effects) as [DSPFilterType, DSPFilter | null][]
  ).every(([type, want]) => {
    const have = config.filters.filter((f) => f.type === type && f.enabled);
    return want
      ? have.length === 1 && sameFilter(have[0], want)
      : have.length === 0;
  });
  const firs = config.filters.filter(
    (f) => f.type === DSPFilterType.CONVOLUTION && userFir.ids.has(f.ir_id),
  );
  const firOk = userFir.filter
    ? firs.length === 1 && sameFilter(firs[0], userFir.filter)
    : firs.length === 0;
  if (!eqOk || !fxOk || !firOk) return "differs";
  return config.enabled ? "ok" : "dsp_off";
}
