// Bedtime setups as they are saved in the user preference equalizer_bedtime: which rooms, two or
// three things to play, how loud, how each one starts, the sleep timer, who it plays as and the
// story suggestions; and the person of each room. Fields this app does
// not know are kept. Pure, so it is tested without a server. Claude AI, 2026-12-20.
import {
  MediaType,
  type MediaItemImage,
  type QueueItem,
} from "@/plugins/api/interfaces";

export const BEDTIME_PREFERENCE_KEY = "equalizer_bedtime";
export const BEDTIME_FORMAT = 1;
export const MAX_CHOICES = 3;
export const MAX_NAME = 40;
export const DEFAULT_MINUTES = 30;
export const DEFAULT_AGE = 7;
export const AGE_RANGE = { min: 2, max: 16 } as const;

/** shuffle; from the start (a podcast: its newest episode); or go on where it stopped (a
 *  podcast: the next episode not heard to the end) */
export type How = "shuffle" | "start" | "continue";

/** What can be played at bedtime, and the ways each can start, the first being the default. */
export const HOWS: Partial<Record<MediaType, How[]>> = {
  [MediaType.PLAYLIST]: ["shuffle", "start", "continue"],
  [MediaType.ALBUM]: ["start", "continue", "shuffle"],
  [MediaType.PODCAST]: ["continue", "start"],
  [MediaType.AUDIOBOOK]: ["continue"],
  [MediaType.PODCAST_EPISODE]: ["continue"],
  [MediaType.RADIO]: ["start"],
};
export const BEDTIME_TYPES = Object.keys(HOWS) as MediaType[];
export const howsFor = (type: MediaType): How[] => HOWS[type] ?? ["start"];

export interface BedtimeChoice {
  uri: string;
  name: string;
  mediaType: MediaType;
  how: How;
  /** the track it was at last, for "continue" on a playlist or album */
  lastTrack: string | null;
  [key: string]: unknown;
}

export interface Bedtime {
  id: string;
  name: string;
  /** the rooms; several play together, led by the first */
  rooms: string[];
  choices: BedtimeChoice[];
  /** a different choice each night, in turn */
  rotate: boolean;
  /** 0-100 within the room's limit; null leaves it */
  volume: number | null;
  /** the sleep timer; null for none */
  minutes: number | null;
  /** the choice played last, and the night it was (YYYY-MM-DD) */
  last: number;
  lastNight: string | null;
  /** the Music Assistant user it plays as (their own music account streams); null: the
   *  person of the first room that has one, else whoever starts it */
  playAs: string | null;
  /** the child's age, for the story suggestions */
  age: number;
  /** what the story suggestions found, showed and were told */
  suggest: SuggestState;
  [key: string]: unknown;
}

export interface BedtimeState {
  setups: Bedtime[];
  /** the person of a room by player id, who bedtime there plays as by default */
  people: Record<string, string>;
  [key: string]: unknown;
}

const isObject = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === "object" && !Array.isArray(v);
const text = (v: unknown, fallback = "") =>
  typeof v === "string" ? v : fallback;
const num = (v: unknown): number | null =>
  typeof v === "number" && Number.isFinite(v) ? v : null;
const MEDIA_TYPES = new Set<string>(BEDTIME_TYPES);
const ids = (v: unknown, max: number): string[] =>
  (Array.isArray(v) ? v : [])
    .filter((x): x is string => typeof x === "string" && !!x)
    .slice(-max);
const NIGHT = /^\d{4}-\d{2}-\d{2}$/;

/** A story suggestion as it is kept until it is added, declined or replaced. */
export interface Suggestion {
  /** what it is known by, the same on every account of a service (see suggest.ts) */
  key: string;
  uri: string;
  name: string;
  by: string;
  seconds: number;
  image: MediaItemImage | null;
}

export interface SuggestState {
  /** when it last searched (ms), 0 for never */
  at: number;
  /** how many searches, to take the next search words in turn */
  turn: number;
  list: Suggestion[];
  /** keys shown before and keys declined, never suggested again */
  shown: string[];
  declined: string[];
  /** the playlist uri "add to the list" puts them in */
  target: string | null;
  [key: string]: unknown;
}

export const MAX_REMEMBERED = 400;
export const emptySuggest = (): SuggestState => ({
  at: 0,
  turn: 0,
  list: [],
  shown: [],
  declined: [],
  target: null,
});

function readSuggestion(raw: unknown): Suggestion | null {
  if (!isObject(raw) || typeof raw.key !== "string" || !raw.key) return null;
  if (typeof raw.uri !== "string" || !raw.uri) return null;
  const image = isObject(raw.image) && typeof raw.image.path === "string";
  return {
    key: raw.key,
    uri: raw.uri,
    name: text(raw.name, raw.uri),
    by: text(raw.by),
    seconds: Math.max(0, num(raw.seconds) ?? 0),
    image: image ? (raw.image as unknown as MediaItemImage) : null,
  };
}

function readSuggest(raw: unknown): SuggestState {
  if (!isObject(raw)) return emptySuggest();
  return {
    ...raw,
    at: Math.max(0, num(raw.at) ?? 0),
    turn: Math.max(0, Math.round(num(raw.turn) ?? 0)),
    list: (Array.isArray(raw.list) ? raw.list : [])
      .map(readSuggestion)
      .filter((x): x is Suggestion => !!x),
    shown: ids(raw.shown, MAX_REMEMBERED),
    declined: ids(raw.declined, MAX_REMEMBERED),
    target: typeof raw.target === "string" && raw.target ? raw.target : null,
  };
}

function readChoice(raw: unknown): BedtimeChoice | null {
  if (!isObject(raw) || typeof raw.uri !== "string" || !raw.uri) return null;
  const type = text(raw.mediaType);
  if (!MEDIA_TYPES.has(type)) return null;
  const mediaType = type as MediaType;
  const hows = howsFor(mediaType);
  const how = hows.includes(raw.how as How) ? (raw.how as How) : hows[0];
  return {
    ...raw,
    uri: raw.uri,
    name: text(raw.name, raw.uri),
    mediaType,
    how,
    lastTrack:
      typeof raw.lastTrack === "string" && raw.lastTrack ? raw.lastTrack : null,
  };
}

function readSetup(raw: unknown): Bedtime | null {
  if (!isObject(raw) || typeof raw.id !== "string" || !raw.id) return null;
  const rooms = [
    ...new Set(
      (Array.isArray(raw.rooms) ? raw.rooms : []).filter(
        (r): r is string => typeof r === "string" && !!r,
      ),
    ),
  ];
  const choices = (Array.isArray(raw.choices) ? raw.choices : [])
    .map(readChoice)
    .filter((c): c is BedtimeChoice => !!c)
    .slice(0, MAX_CHOICES);
  const volume = num(raw.volume);
  const minutes = num(raw.minutes);
  const last = num(raw.last) ?? 0;
  const age = num(raw.age) ?? DEFAULT_AGE;
  return {
    ...raw,
    id: raw.id,
    name: text(raw.name).slice(0, MAX_NAME),
    rooms,
    choices,
    rotate: raw.rotate === true,
    volume:
      volume === null ? null : Math.round(Math.min(100, Math.max(0, volume))),
    minutes:
      minutes === null || minutes <= 0
        ? null
        : Math.round(Math.min(240, Math.max(1, minutes))),
    last: Math.max(0, Math.round(last)),
    lastNight:
      typeof raw.lastNight === "string" && NIGHT.test(raw.lastNight)
        ? raw.lastNight
        : null,
    playAs: typeof raw.playAs === "string" && raw.playAs ? raw.playAs : null,
    age: Math.round(Math.min(AGE_RANGE.max, Math.max(AGE_RANGE.min, age))),
    suggest: readSuggest(raw.suggest),
  };
}

function readPeople(raw: unknown): Record<string, string> {
  if (!isObject(raw)) return {};
  return Object.fromEntries(
    Object.entries(raw).filter(
      (e): e is [string, string] => typeof e[1] === "string" && !!e[1],
    ),
  );
}

/** What is saved, made safe to use: anything broken is left out, unknown fields are kept. */
export function readBedtime(stored: unknown): BedtimeState {
  const raw = isObject(stored) ? stored : {};
  const { v: _format, ...rest } = raw;
  return {
    ...rest,
    setups: (Array.isArray(raw.setups) ? raw.setups : [])
      .map(readSetup)
      .filter((s): s is Bedtime => !!s),
    people: readPeople(raw.people),
  };
}

/** The rooms' people with one room's person set, or cleared with null. */
export function withPerson(
  people: Record<string, string>,
  change: { room: string; user: string | null } | null,
): Record<string, string> {
  if (!change) return people;
  const { [change.room]: _old, ...rest } = people;
  return change.user ? { ...rest, [change.room]: change.user } : rest;
}

export const packBedtime = (state: BedtimeState): Record<string, unknown> => ({
  ...state,
  v: BEDTIME_FORMAT,
});

export const bedtimeFromNewerApp = (stored: unknown) =>
  isObject(stored) && typeof stored.v === "number" && stored.v > BEDTIME_FORMAT;

export const newBedtimeId = () =>
  `bedtime-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

export const emptyBedtime = (): Bedtime => ({
  id: newBedtimeId(),
  name: "",
  rooms: [],
  choices: [],
  rotate: false,
  volume: 20,
  minutes: DEFAULT_MINUTES,
  last: 0,
  lastNight: null,
  playAs: null,
  age: DEFAULT_AGE,
  suggest: emptySuggest(),
});

/** The night a moment belongs to: before noon still counts as the evening before. */
export function nightOf(at: Date): string {
  const d = new Date(at.getTime() - 12 * 3_600_000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Tonight's choice: the first, or with `rotate` the next one in turn on a new night and the
 *  same one again on the same night. */
export function tonight(b: Bedtime, at: Date): number {
  const n = b.choices.length;
  if (n === 0) return -1;
  const last = Math.min(b.last, n - 1);
  if (!b.rotate) return 0;
  if (b.lastNight === null) return 0;
  return b.lastNight === nightOf(at) ? last : (last + 1) % n;
}

/** How Music Assistant is asked to play a choice in the leading room. */
export interface PlayRequest {
  uri: string;
  shuffle?: boolean;
  startItem?: string;
}

type WithOrigin = Pick<QueueItem, "origin" | "media_item"> | null | undefined;

/** The track the queue is at, when it plays from this choice. */
export function trackFrom(
  choice: BedtimeChoice,
  current: WithOrigin,
): string | null {
  const container = current?.origin?.container;
  const track = current?.media_item?.uri;
  return container?.uri === choice.uri && track ? track : null;
}

export function playRequest(
  choice: BedtimeChoice,
  current: WithOrigin,
): PlayRequest {
  const uri = choice.uri;
  const listLike =
    choice.mediaType === MediaType.PLAYLIST ||
    choice.mediaType === MediaType.ALBUM;
  if (listLike) {
    if (choice.how === "shuffle") return { uri, shuffle: true };
    if (choice.how === "continue") {
      const at = trackFrom(choice, current) ?? choice.lastTrack;
      return at
        ? { uri, shuffle: false, startItem: at }
        : { uri, shuffle: false };
    }
    return { uri, shuffle: false };
  }
  if (choice.mediaType === MediaType.PODCAST && choice.how === "start")
    return { uri, startItem: "latest" };
  // a podcast goes on with the next episode not heard to the end, an audiobook or episode
  // where it stopped, and a radio simply plays: Music Assistant does that by itself
  return { uri };
}
