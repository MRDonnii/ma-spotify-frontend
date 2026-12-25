// The sleep timer as numbers and data: how long it fades, how loud each moment, and the record
// kept in the user preference equalizer_sleep. Pure, so it is tested without a server.
// Claude AI, 2026-12-20.
import {
  PlayerType,
  type Player,
  PlaybackState,
} from "@/plugins/api/interfaces";

export const SLEEP_PREFERENCE_KEY = "equalizer_sleep";
export const SLEEP_FORMAT = 1;
/** the quick choices, in minutes */
export const SLEEP_PRESETS = [15, 30, 45, 60] as const;
export const MINUTES_RANGE = { min: 1, max: 240 } as const;
/** the fade is a third of the time, at least one and at most ten minutes */
const FADE_SHARE = 1 / 3;
const FADE_MAX_MIN = 10;
const FADE_MIN_MIN = 1;
/** any manual step away from the volume the fade set (up or down) hands control back */
export const TAKEN_OVER_MARGIN = 1;
/** an expired timer older than this is forgotten without touching any speaker's volume */
export const MAX_STALE_MS = 3 * 3600_000;
/** the server's end and ours count as the same when this close (ms) */
export const SAME_END_MS = 5000;
/** how long a new timer may take to show on the player before it counts as gone (ms) */
export const SETTLE_MS = 15_000;

/** How many minutes of the timer's end are a slow fade. */
export function fadeMinutes(minutes: number): number {
  const m = Math.max(0, minutes);
  return Math.min(
    FADE_MAX_MIN,
    Math.max(Math.min(FADE_MIN_MIN, m), Math.round(m * FADE_SHARE)),
  );
}

/** Minutes typed by hand, made safe; null when it is no number. */
export function cleanMinutes(value: unknown): number | null {
  const n = typeof value === "string" ? Number(value) : value;
  if (typeof n !== "number" || !Number.isFinite(n)) return null;
  return Math.round(
    Math.min(MINUTES_RANGE.max, Math.max(MINUTES_RANGE.min, n)),
  );
}

export interface SleepRoom {
  playerId: string;
  /** the volume before the timer, put back afterwards */
  before: number;
  /** the last volume the fade actually sent to this speaker */
  lastSet?: number;
  /** true once someone changed the volume by hand during the fade */
  takenOver?: boolean;
  [key: string]: unknown;
}

export interface SleepRecord {
  /** the player that holds the timer in Music Assistant */
  playerId: string;
  /** when it stops, ms since 1970 */
  endsAt: number;
  /** how many minutes before the end the fade starts */
  fade: number;
  /** when it was started, ms since 1970 */
  startedAt: number;
  rooms: SleepRoom[];
  [key: string]: unknown;
}

export interface SleepState {
  timers: SleepRecord[];
  [key: string]: unknown;
}

/** The volume a room should have at `now`: as before until the fade, then down to 0 at the end. */
export function volumeAt(
  before: number,
  rec: SleepRecord,
  now: number,
): number {
  const fadeMs = rec.fade * 60_000;
  const left = rec.endsAt - now;
  if (fadeMs <= 0 || left >= fadeMs) return before;
  if (left <= 0) return 0;
  return Math.round((before * left) / fadeMs);
}

/** Whether the fade has started. */
export const fading = (rec: SleepRecord, now: number) =>
  rec.endsAt - now < rec.fade * 60_000;

const isObject = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === "object" && !Array.isArray(v);
const num = (v: unknown): number | null =>
  typeof v === "number" && Number.isFinite(v) ? v : null;
const volume = (v: unknown): number | null => {
  const n = num(v);
  return n === null ? null : Math.round(Math.min(100, Math.max(0, n)));
};

function readRoom(raw: unknown): SleepRoom | null {
  if (!isObject(raw) || typeof raw.playerId !== "string" || !raw.playerId)
    return null;
  const before = volume(raw.before);
  return before === null ? null : { ...raw, playerId: raw.playerId, before };
}

function readRecord(raw: unknown): SleepRecord | null {
  if (!isObject(raw) || typeof raw.playerId !== "string" || !raw.playerId)
    return null;
  const endsAt = num(raw.endsAt);
  if (endsAt === null) return null;
  return {
    ...raw,
    playerId: raw.playerId,
    endsAt,
    fade: Math.max(0, num(raw.fade) ?? 0),
    startedAt: num(raw.startedAt) ?? 0,
    rooms: (Array.isArray(raw.rooms) ? raw.rooms : [])
      .map(readRoom)
      .filter((r): r is SleepRoom => !!r),
  };
}

/** What is saved, made safe to use; one record per player, unknown fields are kept. */
export function readSleep(stored: unknown): SleepState {
  const raw = isObject(stored) ? stored : {};
  const { v: _format, ...rest } = raw;
  const seen = new Set<string>();
  return {
    ...rest,
    timers: (Array.isArray(raw.timers) ? raw.timers : [])
      .map(readRecord)
      .filter((r): r is SleepRecord => {
        if (!r || seen.has(r.playerId)) return false;
        seen.add(r.playerId);
        return true;
      }),
  };
}

export const packSleep = (state: SleepState): Record<string, unknown> => ({
  ...state,
  v: SLEEP_FORMAT,
});

export const sleepFromNewerApp = (stored: unknown) =>
  isObject(stored) && typeof stored.v === "number" && stored.v > SLEEP_FORMAT;

/** The player that holds a speaker's sleep timer: the group or leader it plays along with. */
export function timerOwner(
  playerId: string,
  players: Record<string, Player>,
): string {
  const p = players[playerId];
  if (!p) return playerId;
  if (p.active_group && players[p.active_group]) return p.active_group;
  if (p.synced_to && p.synced_to !== playerId && players[p.synced_to])
    return p.synced_to;
  return playerId;
}

const hasOwnVolume = (p?: Player) =>
  !!p &&
  p.type !== PlayerType.GROUP &&
  typeof p.volume_level === "number" &&
  p.volume_control !== "none";

/** The speakers whose volume the fade turns down, with what they have now. */
export function roomsToFade(
  owner: string,
  players: Record<string, Player>,
): SleepRoom[] {
  const p = players[owner];
  if (!p) return [];
  const ids = [...new Set([owner, ...(p.group_members ?? [])])].filter((id) =>
    hasOwnVolume(players[id]),
  );
  return ids.map((id) => ({
    playerId: id,
    before: Math.round(players[id].volume_level ?? 0),
  }));
}

/** The end Music Assistant has for a player's timer (ms), or null when none runs for a time. */
export function serverEnd(player?: Player): number | null {
  const at = player?.sleep_timer_expires_at;
  return typeof at === "number" ? at * 1000 : null;
}

export const isPlaying = (p?: Player) =>
  p?.playback_state === PlaybackState.PLAYING;

/** What to do with a record now. `ours` is whether the server's timer is still the one the
 *  record was made for. */
export type Step =
  | { kind: "wait" }
  | { kind: "fade"; volumes: { playerId: string; volume: number }[] }
  | { kind: "restore" }
  | { kind: "drop" };

export function nextSleepStep(
  rec: SleepRecord,
  players: Record<string, Player>,
  now: number,
): Step {
  const owner = players[rec.playerId];
  const end = serverEnd(owner);
  const ours = end !== null && Math.abs(end - rec.endsAt) <= SAME_END_MS;
  if (ours) {
    if (!fading(rec, now)) return { kind: "wait" };
    return {
      kind: "fade",
      volumes: rec.rooms.map((r) => ({
        playerId: r.playerId,
        volume: volumeAt(r.before, rec, now),
      })),
    };
  }
  // a record hours or days past its end is stale and must never turn a room back up
  if (now - rec.endsAt > MAX_STALE_MS) return { kind: "drop" };
  // a timer just started may not have reached the player's state yet
  if (end === null && now - rec.startedAt < SETTLE_MS) return { kind: "wait" };
  // the timer ended, or was changed or taken off elsewhere: the volume goes back, unless
  // something new plays already after the end
  if (end !== null) return { kind: "drop" };
  if (now >= rec.endsAt - SAME_END_MS && isPlaying(owner))
    return { kind: "drop" };
  return { kind: "restore" };
}
