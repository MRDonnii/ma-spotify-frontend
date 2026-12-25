// What is stored about loudness: the checks of one round, under which conditions they were
// made, and what each speaker was turned down by. Pure data. Claude AI, 2026-12-20.
import { decodeDb, encodeDb } from "../rooms/roomData";

/** Whether the browser says that it leaves the microphone's sound alone. */
export type MicProcessing = "raw" | "processed" | "unknown";

/** What must be the same for two rooms to be comparable. */
export interface Conditions {
  /** this browser on this device */
  deviceId: string;
  /** what the device is called, to show */
  device: string;
  /** the microphone's name */
  mic: string;
  processing: MicProcessing;
  /** the volume the speakers played at, 0-100 */
  volume: number;
}

export interface LevelCheck {
  date: string;
  under: Conditions;
  /** the speaker in its room without its DSP, dB on RESPONSE_FREQS */
  db: number[];
  /** filters that were on and could not be taken out (loudness.ts); "" when none */
  unknown: string;
  /** how far the places in the room were apart, dB */
  spread: number;
  /** against the check it replaced, dB: how well it repeats */
  repeat?: number;
  /** not to be counted in */
  out?: boolean;
}

/** A DSP that was off before it was switched on for an adjustment: what to go back to. */
export interface WasOff {
  /** the filters that were on in it */
  on: number[];
  input: number;
  output: number;
}

/** What a speaker was turned down by, on top of its own output gain. */
export interface AppliedLevel {
  /** 0 or less, dB */
  db: number;
  /** the speaker's own output gain without it */
  own: number;
  date: string;
  /** stored as its own trailing Gain filter (new server) rather than output_gain */
  filter?: boolean;
  /** a default Safety Limiter was appended when this level was applied */
  addedLimiter?: boolean;
  wasOff?: WasOff;
  /** what it had before this, until it is known that this one arrived */
  was?: AppliedLevel;
}

export interface LevelsState {
  /** the round that is under way; null before the first */
  round: Conditions | null;
  checks: Record<string, LevelCheck>;
  applied: Record<string, AppliedLevel>;
}

export const emptyLevels = (): LevelsState => ({
  round: null,
  checks: {},
  applied: {},
});

export type Difference = "device" | "mic" | "processing" | "volume";

/** What was different, so two checks say nothing about each other. */
export function differences(a: Conditions, b: Conditions): Difference[] {
  const out: Difference[] = [];
  if (a.deviceId !== b.deviceId) out.push("device");
  else if (a.mic !== b.mic) out.push("mic");
  else if (a.processing !== b.processing) out.push("processing");
  if (a.volume !== b.volume) out.push("volume");
  return out;
}

/** Whether the microphone's sound is left alone, from the settings of its track. */
export function micProcessing(
  s: Pick<
    MediaTrackSettings,
    "autoGainControl" | "noiseSuppression" | "echoCancellation"
  >,
): MicProcessing {
  const all = [s.autoGainControl, s.noiseSuppression, s.echoCancellation];
  if (all.some((v) => !!v)) return "processed";
  return all.every((v) => v !== undefined) ? "raw" : "unknown";
}

/** A check added to the round. One made under other conditions starts a new round: nothing
 *  from before is compared with it. */
export function addCheck(
  state: LevelsState,
  id: string,
  check: LevelCheck,
): LevelsState {
  const same = state.round && !differences(state.round, check.under).length;
  return {
    ...state,
    round: check.under,
    checks: { ...(same ? state.checks : {}), [id]: check },
  };
}

// ---------- reading and storing ----------
type Raw = Record<string, unknown>;
const record = (v: unknown): Raw =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Raw) : {};
const text = (v: unknown) => (typeof v === "string" ? v.slice(0, 80) : "");

function readConditions(v: unknown): Conditions | null {
  const raw = record(v);
  if (typeof raw.deviceId !== "string" || !(Number(raw.volume) > 0))
    return null;
  return {
    deviceId: raw.deviceId,
    device: text(raw.device),
    mic: text(raw.mic),
    processing: raw.processing === "raw" ? "raw" : "unknown",
    volume: Number(raw.volume),
  };
}

function readApplied(v: unknown): AppliedLevel | null {
  const a = record(v);
  if (!Number.isFinite(a.db) || !Number.isFinite(a.own)) return null;
  const off = record(a.wasOff);
  const was = a.was ? readApplied({ ...record(a.was), was: null }) : null;
  return {
    db: Math.min(0, Number(a.db)),
    own: Number(a.own),
    date: text(a.date),
    ...(a.filter === true ? { filter: true } : {}),
    ...(a.addedLimiter === true ? { addedLimiter: true } : {}),
    ...(Array.isArray(off.on)
      ? {
          wasOff: {
            on: off.on.map(Number),
            input: Number(off.input) || 0,
            output: Number(off.output) || 0,
          },
        }
      : {}),
    ...(was ? { was } : {}),
  };
}

export function readLevels(stored: unknown): LevelsState {
  const raw = record(stored);
  const out = emptyLevels();
  out.round = readConditions(raw.round);
  for (const [id, v] of Object.entries(record(raw.checks))) {
    const c = record(v);
    const under = readConditions(c.under);
    const db = typeof c.db === "string" ? decodeDb(c.db) : null;
    // only what can be compared with the round is kept
    if (!under || !db || !out.round || differences(out.round, under).length)
      continue;
    out.checks[id] = {
      date: text(c.date),
      under,
      db,
      unknown: text(c.unknown),
      spread: Number(c.spread) || 0,
      ...(Number.isFinite(c.repeat) ? { repeat: Number(c.repeat) } : {}),
      ...(c.out === true ? { out: true } : {}),
    };
  }
  for (const [id, v] of Object.entries(record(raw.applied))) {
    const applied = readApplied(v);
    if (applied) out.applied[id] = applied;
  }
  return out;
}

export const packLevels = (state: LevelsState): unknown => ({
  v: 1,
  ...state,
  checks: Object.fromEntries(
    Object.entries(state.checks).map(([id, c]) => [
      id,
      { ...c, db: encodeDb(c.db) },
    ]),
  ),
});
