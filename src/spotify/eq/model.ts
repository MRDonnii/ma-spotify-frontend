// The equalizer model of the Spotify layout's EQ (Claude AI, 2026-11-22). The EQ logic in
// src/spotify/eq/ is ported from the user's own desktop EQ (plain JS) to TypeScript; it extends
// Music Assistant's parametric EQ and runs on MA's own DSP (parametric_eq, or a convolution
// filter when the EQ needs more than parametric_eq can do).

/** Filter types. LSC/HSC are shelves with centre frequency and Q (RBJ cookbook). */
export type EqBandType =
  "PK" | "LSC" | "HSC" | "HP" | "LP" | "NO" | "BP" | "AP";
export const EQ_BAND_TYPES: EqBandType[] = [
  "PK",
  "LSC",
  "HSC",
  "HP",
  "LP",
  "NO",
  "BP",
  "AP",
];

/** One ear (channel); a band without one plays on both. */
export type EqEar = "L" | "R";

export interface EqBand {
  id: string;
  enabled: boolean;
  type: EqBandType;
  freq: number;
  gain: number;
  q: number;
  /** HP/LP steepness in dB/octave (12, 24, 36, 48); 12 when absent */
  slope?: number;
  /** HP/LP as Linkwitz-Riley (crossovers) */
  lr?: boolean;
  channel?: EqEar;
}

/** GraphicEQ points: frequency (Hz) and gain (dB), sorted by frequency. */
export type GraphicPoint = [number, number];

/** Speaker placement: distance to each speaker (cm) and polarity. */
export interface EqSpeakers {
  distL: number;
  distR: number;
  invertL: boolean;
  invertR: boolean;
}

export type EqDynamicsMode = "off" | "limiter" | "compressor" | "night";

/** Effects that run as Music Assistant's own filters next to the EQ. */
export interface EqEffects {
  /** when false the speakers' own effect filters are left alone */
  manage: boolean;
  crossfeed: { enabled: boolean; strength: number; soundstage: number };
  /** -1 (left) .. 1 (right) */
  balance: number;
  /** 0 mono .. 1 unchanged .. 2 widest */
  width: number;
  dynamics: EqDynamicsMode;
}

export interface EqModel {
  enabled: boolean;
  preamp: number;
  /** extra preamp for one ear only, dB */
  earPreamp?: Partial<Record<EqEar, number>>;
  bands: EqBand[];
  graphic?: GraphicPoint[];
  /** gentle bass/treble lift for low volume, 0–10 dB */
  loudness?: number;
  speakers?: EqSpeakers;
  effects?: EqEffects;
  /** the user's own FIR (WAV) in MA's IR library, played after the EQ */
  fir?: { irId: string; name: string; gain: number };
  /** balance: a boost lowers the floor (preamp) as much as it lifts */
  autoBalance?: boolean;
}

export const DEFAULT_EFFECTS: EqEffects = {
  manage: false,
  crossfeed: { enabled: false, strength: 0.2, soundstage: 0.5 },
  balance: 0,
  width: 1,
  dynamics: "off",
};

export const DEFAULT_SPEAKERS: EqSpeakers = {
  distL: 0,
  distR: 0,
  invertL: false,
  invertR: false,
};

let idCounter = 0;
/** A short unique id for a band (crypto.randomUUID is not everywhere). */
export function bandId(): string {
  idCounter = (idCounter + 1) % 1_000_000;
  return `b${Date.now().toString(36)}${idCounter.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

export function newBand(freq = 1000, type: EqBandType = "PK"): EqBand {
  return {
    id: bandId(),
    enabled: true,
    type,
    freq,
    gain: 0,
    q: type === "PK" ? 1 : Math.SQRT1_2,
  };
}

export function emptyModel(): EqModel {
  return { enabled: true, preamp: 0, bands: [] };
}

/** The EQ a new user starts with: five bands, flat. */
export function defaultModel(): EqModel {
  return {
    enabled: true,
    preamp: 0,
    bands: [
      newBand(60, "LSC"),
      newBand(250),
      newBand(1000),
      newBand(4000),
      newBand(10000, "HSC"),
    ],
  };
}

/** Whether a band has a gain of its own (the others only shape). */
export const typeHasGain = (type: EqBandType) =>
  type === "PK" || type === "LSC" || type === "HSC";
/** Low/high cut: the only types with a slope. */
export const typeHasSlope = (type: EqBandType) =>
  type === "HP" || type === "LP";

export const onEar = (band: EqBand, ear: EqEar) =>
  !band.channel || band.channel === ear;

/** True when left and right differ. */
export function usesEars(model: EqModel): boolean {
  return (
    model.bands.some((b) => b.enabled && !!b.channel) ||
    !!model.earPreamp?.L ||
    !!model.earPreamp?.R
  );
}

/** A deep copy that is safe to edit. */
export function cloneModel(model: EqModel): EqModel {
  return JSON.parse(JSON.stringify(model)) as EqModel;
}
