// What is saved about evening mode: the sound, the plan and who runs it. Pure data.
// Claude AI, 2026-12-20.
import { newId } from "../rooms/roomData";
import type { Claim } from "./election";
import {
  BASS_RANGE,
  DEFAULT_SOUND,
  MAX_VOLUME_RANGE,
  STRENGTHS,
  TREBLE_RANGE,
  type EveningSound,
  type Strength,
} from "./layer";
import { isTime, isZone, type Plan } from "./schedule";

/** Who makes the planned changes: a page of this app that is open, or Home Assistant. */
export type RunBy = "app" | "ha";

/** The volume limit a speaker had (`before`) and the one evening mode gave it (`set`). */
export interface Limit {
  before: number;
  set: number;
}
export interface PresetIds {
  normal: string;
  evening: string;
}

export interface EveningState {
  sound: EveningSound;
  /** speakers with a sound of their own */
  own: Record<string, EveningSound>;
  plans: Plan[];
  by: RunBy;
  /** when evening mode was last switched on a speaker, ms */
  done: Record<string, number>;
  claims: Record<string, Claim>;
  limits: Record<string, Limit>;
  /** the two DSP presets on the server, for Home Assistant */
  presets: Record<string, PresetIds>;
}

type Raw = Record<string, unknown>;
const asRecord = (v: unknown): Raw =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Raw) : {};
const within = (v: unknown, range: { min: number; max: number }) =>
  typeof v === "number" && Number.isFinite(v)
    ? Math.max(range.min, Math.min(range.max, v))
    : null;

export function cleanSound(v: unknown): EveningSound {
  const raw = asRecord(v);
  return {
    strength: STRENGTHS.includes(raw.strength as Strength)
      ? (raw.strength as Strength)
      : DEFAULT_SOUND.strength,
    bass: within(raw.bass, BASS_RANGE) ?? DEFAULT_SOUND.bass,
    treble: within(raw.treble, TREBLE_RANGE) ?? DEFAULT_SOUND.treble,
    compressor:
      typeof raw.compressor === "boolean"
        ? raw.compressor
        : DEFAULT_SOUND.compressor,
    maxVolume: within(raw.maxVolume, MAX_VOLUME_RANGE),
  };
}

function cleanPlan(v: unknown): Plan | null {
  const raw = asRecord(v);
  if (!isTime(raw.from) || !isTime(raw.to)) return null;
  return {
    id: typeof raw.id === "string" && raw.id ? raw.id : newId(),
    player: typeof raw.player === "string" ? raw.player : null,
    on: raw.on !== false,
    from: raw.from,
    to: raw.to,
    days: Array.isArray(raw.days)
      ? raw.days.filter(
          (d): d is number => Number.isInteger(d) && d >= 0 && d < 7,
        )
      : [],
    playing: raw.playing === "wait" ? "wait" : "switch",
    zone: typeof raw.zone === "string" && isZone(raw.zone) ? raw.zone : "UTC",
  };
}

const mapped = <T>(v: unknown, read: (x: Raw) => T | null) =>
  Object.fromEntries(
    Object.entries(asRecord(v)).flatMap(([id, x]) => {
      const value = read(asRecord(x));
      return value ? [[id, value] as const] : [];
    }),
  );

export function readState(v: unknown): EveningState {
  const raw = asRecord(v);
  return {
    sound: cleanSound(raw.sound),
    own: mapped(raw.own, cleanSound),
    plans: (Array.isArray(raw.plans) ? raw.plans : [])
      .map(cleanPlan)
      .filter((p): p is Plan => !!p),
    by: raw.by === "ha" ? "ha" : "app",
    done: Object.fromEntries(
      Object.entries(asRecord(raw.done)).filter(
        (e): e is [string, number] => typeof e[1] === "number",
      ),
    ),
    claims: mapped(raw.claims, (c) =>
      typeof c.key === "string" && typeof c.by === "string"
        ? { key: c.key, by: c.by }
        : null,
    ),
    limits: mapped(raw.limits, (l) =>
      typeof l.before === "number" && typeof l.set === "number"
        ? { before: l.before, set: l.set }
        : null,
    ),
    presets: mapped(raw.presets, (p) =>
      typeof p.normal === "string" && typeof p.evening === "string"
        ? { normal: p.normal, evening: p.evening }
        : null,
    ),
  };
}

export const soundFor = (state: EveningState, player: string): EveningSound =>
  state.own[player] ?? state.sound;

export const without = <T>(record: Record<string, T>, key: string) => {
  const { [key]: _gone, ...rest } = record;
  return rest;
};
