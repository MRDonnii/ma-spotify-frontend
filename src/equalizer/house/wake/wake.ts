// The user's wake-ups as they are stored (user preference `equalizer_wake`), and the automation
// for Home Assistant made from one. Pure functions. Claude AI, 2026-12-20.
import { isTime } from "../../evening/schedule";
import { newId } from "../../rooms/roomData";

export const WAKE_PREFERENCE_KEY = "equalizer_wake";
/** The format written. A higher one stored by a newer app is not written over. */
export const WAKE_FORMAT = 1;
/** Where the guide says the blueprint is put. */
export const WAKE_BLUEPRINT_PATH = "music_assistant/wake-up-music.yaml";

export const VOLUME = { min: 0, max: 100 } as const;
export const FADE_MINUTES = { min: 1, max: 60 } as const;
export const DEFAULT_WAKE = {
  time: "07:00",
  days: [1, 2, 3, 4, 5],
  startVolume: 5,
  targetVolume: 25,
  fadeMinutes: 10,
  mediaType: "playlist",
} as const;
/** Monday first, as days are shown; 0 is Sunday, as in Date.getDay(). */
export const WEEK = [1, 2, 3, 4, 5, 6, 0];
const DAY_CODES = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];

export interface WakeMedia {
  uri: string;
  name: string;
  mediaType: string;
}

export interface Alarm {
  id: string;
  name: string;
  playerId: string;
  /** "HH:MM", Home Assistant's own time */
  time: string;
  days: number[];
  media: WakeMedia;
  shuffle: boolean;
  /** percent, below targetVolume */
  startVolume: number;
  /** percent */
  targetVolume: number;
  fadeMinutes: number;
}

/** A wake-up being made: the music may not be chosen yet. */
export interface AlarmDraft extends Omit<Alarm, "media"> {
  media: WakeMedia | null;
}

export const newDraft = (playerId = ""): AlarmDraft => ({
  id: newId(),
  name: "",
  playerId,
  time: DEFAULT_WAKE.time,
  days: [...DEFAULT_WAKE.days],
  media: null,
  shuffle: false,
  startVolume: DEFAULT_WAKE.startVolume,
  targetVolume: DEFAULT_WAKE.targetVolume,
  fadeMinutes: DEFAULT_WAKE.fadeMinutes,
});

export interface WakeState {
  alarms: Alarm[];
  /** stored by a newer app in a format this one does not know: it is not written */
  newer: boolean;
}

type Raw = Record<string, unknown>;
const asRecord = (v: unknown): Raw =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Raw) : {};
const whole = (v: unknown, min: number, max: number, fallback: number) =>
  typeof v === "number" && Number.isFinite(v)
    ? Math.round(Math.max(min, Math.min(max, v)))
    : fallback;

/** The two volumes within 0-100, the start below the target. */
export function volumes(
  start: unknown,
  target: unknown,
): { startVolume: number; targetVolume: number } {
  const targetVolume = whole(
    target,
    VOLUME.min + 1,
    VOLUME.max,
    DEFAULT_WAKE.targetVolume,
  );
  const startVolume = whole(
    start,
    VOLUME.min,
    targetVolume - 1,
    Math.min(DEFAULT_WAKE.startVolume, targetVolume - 1),
  );
  return { startVolume, targetVolume };
}

export const cleanDays = (v: unknown): number[] =>
  Array.isArray(v)
    ? [
        ...new Set(
          v.filter((d): d is number => Number.isInteger(d) && d >= 0 && d < 7),
        ),
      ].sort((a, b) => WEEK.indexOf(a) - WEEK.indexOf(b))
    : [...DEFAULT_WAKE.days];

function cleanMedia(v: unknown): WakeMedia | null {
  const raw = asRecord(v);
  if (typeof raw.uri !== "string" || !raw.uri.trim()) return null;
  return {
    uri: raw.uri.trim(),
    name: typeof raw.name === "string" ? raw.name : raw.uri,
    mediaType:
      typeof raw.mediaType === "string" && raw.mediaType
        ? raw.mediaType
        : DEFAULT_WAKE.mediaType,
  };
}

/** One wake-up as stored, or null when it lacks what Home Assistant needs. */
export function cleanAlarm(v: unknown): Alarm | null {
  const raw = asRecord(v);
  const media = cleanMedia(raw.media);
  if (typeof raw.playerId !== "string" || !raw.playerId || !media) return null;
  return {
    id: typeof raw.id === "string" && raw.id ? raw.id : newId(),
    name: typeof raw.name === "string" ? raw.name.trim() : "",
    playerId: raw.playerId,
    time: isTime(raw.time) ? raw.time : DEFAULT_WAKE.time,
    days: cleanDays(raw.days),
    media,
    shuffle: raw.shuffle === true,
    ...volumes(raw.startVolume, raw.targetVolume),
    fadeMinutes: whole(
      raw.fadeMinutes,
      FADE_MINUTES.min,
      FADE_MINUTES.max,
      DEFAULT_WAKE.fadeMinutes,
    ),
  };
}

export function readWake(v: unknown): WakeState {
  const raw = asRecord(v);
  return {
    alarms: (Array.isArray(raw.alarms) ? raw.alarms : [])
      .map(cleanAlarm)
      .filter((a): a is Alarm => !!a),
    newer: typeof raw.v === "number" && raw.v > WAKE_FORMAT,
  };
}

/** What is written to the user preference. */
export const packWake = (alarms: Alarm[]) => ({
  v: WAKE_FORMAT,
  alarms: alarms.map((a) => cleanAlarm(a)).filter((a): a is Alarm => !!a),
});

const text = (v: string) => JSON.stringify(v);
/** A name inside a YAML comment: one line. */
const oneLine = (v: string) => v.replace(/[\r\n]+/g, " ").trim();

/** An automation to paste into Home Assistant's YAML editor. The speaker is chosen there, as
 *  Home Assistant's name for it is not known here. */
export function wakeYaml(alarm: Alarm, title: string, speaker: string): string {
  const { startVolume, targetVolume } = volumes(
    alarm.startVolume,
    alarm.targetVolume,
  );
  const days = cleanDays(alarm.days);
  return `alias: ${text(title)}
use_blueprint:
  path: ${WAKE_BLUEPRINT_PATH}
  input:
    # the speaker in Music Assistant: ${oneLine(speaker)}
    player: media_player.CHANGE_ME
    wake_at: "${isTime(alarm.time) ? alarm.time : DEFAULT_WAKE.time}:00"
    days: [${days.map((d) => DAY_CODES[d]).join(", ")}]
    media_id: ${text(alarm.media.uri)}
    media_type: ${text(alarm.media.mediaType || DEFAULT_WAKE.mediaType)}
    shuffle: ${alarm.shuffle}
    start_volume: ${startVolume}
    target_volume: ${targetVolume}
    fade_minutes: ${whole(alarm.fadeMinutes, FADE_MINUTES.min, FADE_MINUTES.max, DEFAULT_WAKE.fadeMinutes)}
    # optional: a toggle helper that must be on, to switch the wake-up off for a while
    # enabled_switch: input_boolean.CHANGE_ME
`;
}

/** What `volume` on the app's scale is on the speaker's full scale, with the room's limit. */
export const onFullScale = (volume: number, roomLimit: number) =>
  Math.floor((volume * roomLimit) / VOLUME.max);
