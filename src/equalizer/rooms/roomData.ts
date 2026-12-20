// What is stored per room (speaker): its measurements, the numbered versions of its EQ and
// the DSP it had before the first measurement. Pure data: reading (also the older format with
// one measurement per speaker), adding, removing, and the rule for what is dropped when the
// list is full. Claude AI, 2026-12-20.
import type { DSPConfig, DSPFilter } from "@/plugins/api/interfaces";
import { cleanMicProfiles, type MicProfile } from "../measure/micProfile";
import { FIT_RANGES, type FitRange } from "../measure/autofit";
import type { Trust } from "../measure/analysis";
import type { EqModel, EqTaste, EqTone } from "../model";
import { sanitizeModel } from "../presets";
import { unknownFields } from "../stored";
import { cleanTaste } from "../taste/curve";
import type { EqChain } from "./chain";

/** The format written. Raised only when an older app must not write over it any more; a new
 *  field does not need that, as fields an app does not know are carried along. */
const FORMAT = 1;
/** Saved by a newer app in a format this one would damage. */
export const fromNewerApp = (stored: unknown) =>
  Number(asRecord(stored).v) > FORMAT;

/** Points of a measurement (RESPONSE_FREQS). */
export const MEASUREMENT_POINTS = 240;
/** Points of how much the places disagree: every eighth of those. */
export const SPREAD_POINTS = 30;
/** Entries kept per room, "before the first measurement" not counted. */
export const MAX_ENTRIES = 8;
const NAME_LENGTH = 40;

/** A room measurement, smoothed: dB on RESPONSE_FREQS, the speaker and the room without the
 *  speaker's DSP. A calibration file is taken out already, a microphone profile is not. */
/** How long the room rang when it was measured; null when noise hid it. For the user to know:
 *  no EQ is made from it. */
export interface RoomDecay {
  seconds: number | null;
  doubleSlope: boolean;
}

export interface RoomMeasurement {
  id: string;
  date: string;
  positions: number;
  db: number[];
  /** what it was measured with ("iPhone"); "" when not known */
  device: string;
  /** a calibration file was used */
  calibrated: boolean;
  name?: string;
  /** the range that stood clear of the noise, Hz */
  trusted?: [number, number];
  trust?: Trust;
  /** how much the places disagree, dB on SPREAD_POINTS (measure/positions.ts) */
  spread?: number[];
  /** how far up it was chosen to correct */
  range?: FitRange;
  decay?: RoomDecay;
  /** from before the speaker was moved */
  archived?: boolean;
}
const MEASUREMENT_FIELDS: Record<keyof RoomMeasurement, true> = {
  id: true,
  date: true,
  positions: true,
  db: true,
  device: true,
  calibrated: true,
  name: true,
  trusted: true,
  trust: true,
  spread: true,
  range: true,
  decay: true,
  archived: true,
};

export type Tone = Pick<EqTone, "bass" | "treble">;

export interface RoomVersion {
  id: string;
  /** Version 1, 2 …; never used twice in a room */
  n: number;
  date: string;
  model: EqModel;
  /** bass and treble on top, dB */
  tone?: Tone;
  /** "My taste" as it was when it was put on; the limit below counts for it too */
  taste?: EqTaste;
  /** the other filters that shaped the sound with it */
  chain: EqChain;
  /** the measurement it was made from */
  measurementId?: string;
  name?: string;
  /** what the speaker was called then: another name now may mean it was moved */
  speaker?: string;
  /** where the speaker stops playing bass, for the tone (tone.ts) */
  limit?: number;
  archived?: boolean;
}
const VERSION_FIELDS: Record<keyof RoomVersion, true> = {
  id: true,
  n: true,
  date: true,
  model: true,
  tone: true,
  taste: true,
  chain: true,
  measurementId: true,
  name: true,
  speaker: true,
  limit: true,
  archived: true,
};

export interface Room {
  /** the highest version number given so far */
  counter: number;
  /** the speaker's DSP before its first measurement */
  before?: { date: string; config: DSPConfig };
  measurements: RoomMeasurement[];
  versions: RoomVersion[];
  /** date of the last measurement taken over from the older format */
  imported?: string;
  /** what the speaker was called when last saved */
  name?: string;
}
const ROOM_FIELDS: Record<keyof Room, true> = {
  counter: true,
  before: true,
  measurements: true,
  versions: true,
  imported: true,
  name: true,
};

export interface RoomsState {
  rooms: Record<string, Room>;
  /** microphone corrections by device (deviceKey) */
  mics: Record<string, MicProfile>;
}
/** Also what a backup file has around them. */
const STATE_FIELDS: Record<keyof RoomsState | "v" | "type" | "date", true> = {
  rooms: true,
  mics: true,
  v: true,
  type: true,
  date: true,
};

/** One line of a room's list: a version with its measurement, or a measurement not used yet. */
export interface RoomEntry {
  id: string;
  date: string;
  name?: string;
  version?: RoomVersion;
  measurement?: RoomMeasurement;
  archived: boolean;
}

export const emptyRoom = (): Room => ({
  counter: 0,
  measurements: [],
  versions: [],
});

let idCounter = 0;
export const newId = () =>
  `${Date.now().toString(36)}${(idCounter++ % 1296).toString(36)}${Math.random().toString(36).slice(2, 5)}`;

// ---------- a measurement as a short text (two characters per point, 0.1 dB steps) ----------
const DIGITS =
  "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ-_";
const BASE = DIGITS.length;
const ZERO = (BASE * BASE) / 2;

export function encodeDb(db: number[]): string {
  return db
    .map((v) => {
      const n = Math.max(
        0,
        Math.min(BASE * BASE - 1, Math.round(v * 10) + ZERO),
      );
      return DIGITS[Math.floor(n / BASE)] + DIGITS[n % BASE];
    })
    .join("");
}

export function decodeDb(
  text: string,
  points = MEASUREMENT_POINTS,
): number[] | null {
  if (text.length !== points * 2) return null;
  const out: number[] = [];
  for (let i = 0; i < text.length; i += 2) {
    const hi = DIGITS.indexOf(text[i]);
    const lo = DIGITS.indexOf(text[i + 1]);
    if (hi < 0 || lo < 0) return null;
    out.push((hi * BASE + lo - ZERO) / 10);
  }
  return out;
}

// ---------- reading what is stored ----------
type Raw = Record<string, unknown>;
const asRecord = (v: unknown): Raw =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Raw) : {};
const asList = (v: unknown): Raw[] => (Array.isArray(v) ? v.map(asRecord) : []);
const cleanName = (v: unknown) => {
  const name = typeof v === "string" ? v.trim().slice(0, NAME_LENGTH) : "";
  return name ? { name } : {};
};

const LONGEST_DECAY_S = 20;
const cleanDecay = (v: unknown): { decay?: RoomDecay } => {
  const { seconds, doubleSlope } = asRecord(v);
  const known =
    typeof seconds === "number" && seconds > 0 && seconds < LONGEST_DECAY_S;
  if (!known && seconds !== null) return {};
  return {
    decay: {
      seconds: known ? seconds : null,
      doubleSlope: doubleSlope === true,
    },
  };
};

function readDb(raw: unknown): number[] | null {
  if (typeof raw === "string") return decodeDb(raw);
  if (!Array.isArray(raw) || raw.length !== MEASUREMENT_POINTS) return null;
  const db = raw.map(Number);
  return db.every(Number.isFinite)
    ? db.map((v) => Math.round(v * 10) / 10)
    : null;
}

function cleanMeasurement(raw: Raw): RoomMeasurement | null {
  const db = readDb(raw.db);
  if (!db) return null;
  const spread =
    typeof raw.spread === "string" ? decodeDb(raw.spread, SPREAD_POINTS) : null;
  return {
    ...unknownFields<RoomMeasurement>(raw, MEASUREMENT_FIELDS),
    id: typeof raw.id === "string" && raw.id ? raw.id : newId(),
    date: String(raw.date ?? ""),
    positions: Number(raw.positions) || 1,
    db,
    device:
      typeof raw.device === "string" ? raw.device.slice(0, NAME_LENGTH) : "",
    calibrated: raw.calibrated === true,
    ...cleanName(raw.name),
    ...(Array.isArray(raw.trusted) && raw.trusted.length === 2
      ? { trusted: [Number(raw.trusted[0]), Number(raw.trusted[1])] }
      : {}),
    ...(TRUSTS.includes(raw.trust as Trust)
      ? { trust: raw.trust as Trust }
      : {}),
    ...(spread ? { spread } : {}),
    ...(typeof raw.range === "string" && raw.range in FIT_RANGES
      ? { range: raw.range as FitRange }
      : {}),
    ...cleanDecay(raw.decay),
    ...(raw.archived === true ? { archived: true } : {}),
  };
}
const filters = (v: unknown) =>
  asList(v).filter((f) => !!f.type) as unknown as DSPFilter[];
const cleanTone = (v: unknown): { tone?: Tone } => {
  const raw = asRecord(v);
  const bass = Number(raw.bass) || 0;
  const treble = Number(raw.treble) || 0;
  return bass || treble ? { tone: { bass, treble } } : {};
};
const tasteOf = (v: unknown): { taste?: EqTaste } => {
  const taste = cleanTaste(v);
  return taste ? { taste } : {};
};
const TRUSTS: Trust[] = ["good", "few", "uneven", "noise"];

function cleanRoom(raw: Raw): Room {
  const measurements = asList(raw.measurements)
    .map(cleanMeasurement)
    .filter((m): m is RoomMeasurement => !!m);
  const versions = asList(raw.versions)
    .filter((v) => v.model && Number(v.n) > 0)
    .map((v): RoomVersion => ({
      ...unknownFields<RoomVersion>(v, VERSION_FIELDS),
      id: typeof v.id === "string" && v.id ? v.id : newId(),
      n: Number(v.n),
      date: String(v.date ?? ""),
      model: sanitizeModel(v.model),
      chain: {
        before: filters(asRecord(v.chain).before),
        after: filters(asRecord(v.chain).after),
      },
      ...cleanTone(v.tone),
      ...tasteOf(v.taste),
      ...(measurements.some((m) => m.id === v.measurementId)
        ? { measurementId: String(v.measurementId) }
        : {}),
      ...cleanName(v.name),
      ...(typeof v.speaker === "string" ? { speaker: v.speaker } : {}),
      ...(Number(v.limit) > 0 ? { limit: Number(v.limit) } : {}),
      ...(v.archived === true ? { archived: true } : {}),
    }));
  const before = asRecord(raw.before);
  const config = asRecord(before.config);
  return {
    ...unknownFields<Room>(raw, ROOM_FIELDS),
    counter: Math.max(Number(raw.counter) || 0, ...versions.map((v) => v.n)),
    measurements,
    versions,
    ...(Array.isArray(config.filters)
      ? {
          before: {
            date: String(before.date ?? ""),
            config: config as unknown as DSPConfig,
          },
        }
      : {}),
    ...(typeof raw.imported === "string" ? { imported: raw.imported } : {}),
    ...cleanName(raw.name),
  };
}

/** The stored state, with the older one-measurement-per-speaker format (`legacy`) taken over
 *  once per measurement: nothing in it is lost, and one deleted here does not come back. */
export function readRooms(stored: unknown, legacy?: unknown): RoomsState {
  const raw = asRecord(stored);
  const rooms: Record<string, Room> = {};
  for (const [id, room] of Object.entries(asRecord(raw.rooms)))
    rooms[id] = cleanRoom(asRecord(room));
  for (const [id, old] of Object.entries(asRecord(legacy))) {
    const raw = asRecord(old);
    // it has no id of its own, and is read again until the room is saved: always the same one
    const m = cleanMeasurement({
      ...raw,
      id: raw.id || `old-${id}-${String(raw.date ?? "")}`,
    });
    if (!m) continue;
    const room = rooms[id] ?? emptyRoom();
    // one taken over already, or older than that: an older app left open can put it back there
    if (room.imported !== undefined && m.date <= room.imported) continue;
    rooms[id] = {
      ...room,
      imported: m.date,
      measurements: [...room.measurements, m],
    };
  }
  return {
    ...unknownFields<RoomsState>(raw, STATE_FIELDS),
    rooms,
    mics: cleanMicProfiles(raw.mics),
  };
}

/** The state as it is stored: measurements as short texts, bands without their ids. */
export function packRooms(state: RoomsState): unknown {
  return {
    ...state,
    v: FORMAT,
    mics: state.mics,
    rooms: Object.fromEntries(
      Object.entries(state.rooms).map(([id, room]) => [
        id,
        {
          ...room,
          measurements: room.measurements.map((m) => ({
            ...m,
            db: encodeDb(m.db),
            ...(m.spread ? { spread: encodeDb(m.spread) } : {}),
          })),
          versions: room.versions.map((v) => ({
            ...v,
            model: {
              ...v.model,
              bands: v.model.bands.map(({ id: _id, ...band }) => band),
            },
          })),
        },
      ]),
    ),
  };
}

// ---------- the list ----------
/** A room's list, newest first: every version, and the measurements no version uses. */
export function roomEntries(room: Room): RoomEntry[] {
  const used = new Set(room.versions.map((v) => v.measurementId));
  const entries: RoomEntry[] = [
    ...room.versions.map((version) => ({
      id: version.id,
      date: version.date,
      name: version.name,
      archived: !!version.archived,
      version,
      measurement: room.measurements.find(
        (m) => m.id === version.measurementId,
      ),
    })),
    ...room.measurements
      .filter((m) => !used.has(m.id))
      .map((measurement) => ({
        id: measurement.id,
        date: measurement.date,
        name: measurement.name,
        archived: !!measurement.archived,
        measurement,
      })),
  ];
  return entries.sort((a, b) => b.date.localeCompare(a.date));
}

/** A room without one entry. A version's measurement goes with it, unless another uses it. */
export function removeEntry(room: Room, id: string): Room {
  const gone = room.versions.find((v) => v.id === id);
  const versions = room.versions.filter((v) => v.id !== id);
  const measurementId = gone ? gone.measurementId : id;
  return {
    ...room,
    versions,
    measurements: versions.some((v) => v.measurementId === measurementId)
      ? room.measurements
      : room.measurements.filter((m) => m.id !== measurementId),
  };
}

/** At most MAX_ENTRIES, and as many from before a move: the oldest without a name goes first,
 *  then the oldest with one. The version in use never goes, nor the entry about to be used. */
export function pruneRoom(
  room: Room,
  activeId?: string | null,
  nextId?: string,
): Room {
  const keep = [activeId, nextId].filter((id) => !!id);
  let out = room;
  for (const archived of [false, true]) {
    const list = () => roomEntries(out).filter((e) => e.archived === archived);
    for (let entries = list(); entries.length > MAX_ENTRIES; entries = list()) {
      const oldest = entries
        .filter(
          (e) => !keep.includes(e.id) && !keep.includes(e.measurement?.id),
        )
        .reverse();
      const drop = oldest.find((e) => !e.name) ?? oldest[0];
      if (!drop) break;
      out = removeEntry(out, drop.id);
    }
  }
  return out;
}

/** The speaker stands in another room now: everything measured so far is kept, set apart. */
export function archiveRoom(room: Room): Room {
  const archive = <T extends { archived?: boolean }>(list: T[]): T[] =>
    list.map((x) => ({ ...x, archived: true }));
  return pruneRoom({
    ...room,
    measurements: archive(room.measurements),
    versions: archive(room.versions),
  });
}

/** Adds a measurement, or replaces it when more places were added to it. */
export function addMeasurement(
  room: Room,
  m: RoomMeasurement,
  activeId?: string | null,
): Room {
  return pruneRoom(
    {
      ...room,
      measurements: [
        ...room.measurements.filter((x) => x.id !== m.id),
        { ...m, db: m.db.map((v) => Math.round(v * 10) / 10) },
      ],
    },
    activeId,
  );
}

/** A new version, with the next number; it is the one in use from now on. `nextId` is an entry
 *  that is about to be used, which a full list keeps too. */
export function addVersion(
  room: Room,
  v: Omit<RoomVersion, "n" | "id">,
  nextId?: string,
): { room: Room; version: RoomVersion } {
  const version: RoomVersion = { ...v, id: newId(), n: room.counter + 1 };
  return {
    version,
    room: pruneRoom(
      {
        ...room,
        counter: version.n,
        versions: [...room.versions, version],
      },
      version.id,
      nextId,
    ),
  };
}

export function renameEntry(room: Room, id: string, name: string): Room {
  const rename = <T extends { id: string; name?: string }>(list: T[]): T[] =>
    list.map((x) => {
      if (x.id !== id) return x;
      const { name: _old, ...rest } = x;
      return { ...rest, ...cleanName(name) } as T;
    });
  return {
    ...room,
    measurements: rename(room.measurements),
    versions: rename(room.versions),
  };
}
