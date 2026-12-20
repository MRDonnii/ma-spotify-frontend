// What has played, worked out from what Music Assistant answers. Its play history gives the plays
// in order, but no time and no room, only a filter "played after". So the time of each play is
// found by asking how many plays there are after a moment, halving the window, and the room from
// the rooms' "recently played" lists. Pure, tested with a fake server. Claude AI, 2026-12-20.

/** How many of the plays at indices [offset, offset + limit) were played at or after `after`. */
export type CountAfter = (
  after: number,
  offset: number,
  limit: number,
) => Promise<number>;

/** Times are found to this many seconds. */
export const STEP = 60;

/**
 * The times (epoch seconds, in the right `step`, so the right minute) of the plays at [offset, offset + n), which
 * all lie in [low, high). The history is newest first, and "played after" keeps a prefix of it,
 * so one count splits a run of plays in two; both halves are then searched at the same time.
 */
export async function locateTimes(
  count: CountAfter,
  offset: number,
  n: number,
  low: number,
  high: number,
  step = STEP,
): Promise<number[]> {
  const times = new Array<number>(n).fill(low);
  const solve = async (i0: number, i1: number, a: number, b: number) => {
    if (i0 >= i1) return;
    if (b - a <= step) {
      // one more count where the minute turns, so the clock shows the right minute
      const edge = Math.ceil(a / step) * step;
      if (edge > a && edge < b) {
        const k = await count(edge, i0, i1 - i0);
        times.fill(edge, i0 - offset, i0 + k - offset);
        times.fill(a, i0 + k - offset, i1 - offset);
      } else times.fill(a, i0 - offset, i1 - offset);
      return;
    }
    const m = Math.floor((a + b) / 2);
    const k = await count(m, i0, i1 - i0);
    await Promise.all([solve(i0, i0 + k, m, b), solve(i0 + k, i1, a, m)]);
  };
  await solve(offset, offset + n, low, high);
  return times;
}

/** A moment at or before every play of [offset, offset + n), going back from `high` 1 h, 4 h, 16 h... */
export async function lowerBound(
  count: CountAfter,
  offset: number,
  n: number,
  high: number,
): Promise<number> {
  for (let back = 3600; high - back > 0; back *= 4) {
    if ((await count(high - back, offset, n)) >= n) return high - back;
  }
  return 0;
}

/** How many plays are at or after `after` in all: found by doubling, then halving. */
export async function countAll(
  count: CountAfter,
  after: number,
): Promise<number> {
  const has = async (i: number) => (await count(after, i, 1)) > 0;
  if (!(await has(0))) return 0;
  let lo = 0; // has(lo) is true
  let hi = 1;
  while (await has(hi)) {
    lo = hi;
    hi *= 2;
  }
  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2);
    if (await has(mid)) lo = mid;
    else hi = mid;
  }
  return lo + 1;
}

// ---------------------------------------------------------------------------------------------
// Periods

export type PeriodKind = "all" | "today" | "evening" | "week" | "custom";

export interface Period {
  /** epoch seconds, inclusive; null from the beginning */
  from: number | null;
  /** epoch seconds, exclusive; null up to now */
  to: number | null;
}

const at = (d: Date, days: number, hour: number) =>
  Math.floor(
    new Date(
      d.getFullYear(),
      d.getMonth(),
      d.getDate() + days,
      hour,
    ).getTime() / 1000,
  );

/** Yesterday evening is 18:00 yesterday until 04:00 today; days follow the local clock. */
export function periodRange(
  kind: PeriodKind,
  now: Date,
  custom?: { from: string; to: string },
): Period {
  const nowS = Math.floor(now.getTime() / 1000);
  const upTo = (to: number) => (to >= nowS ? null : to);
  switch (kind) {
    case "today":
      return { from: at(now, 0, 0), to: null };
    case "evening":
      return { from: at(now, -1, 18), to: upTo(at(now, 0, 4)) };
    case "week":
      return { from: at(now, -6, 0), to: null };
    case "custom": {
      const from = custom?.from ? parseDay(custom.from) : null;
      const to = custom?.to ? parseDay(custom.to) : null;
      return {
        from: from === null ? null : at(from, 0, 0),
        to: to === null ? null : upTo(at(to, 1, 0)),
      };
    }
    default:
      return { from: null, to: null };
  }
}

/** "2026-12-19" as a local date; null when it is not one. */
export function parseDay(value: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isNaN(d.getTime()) ? null : d;
}

// ---------------------------------------------------------------------------------------------
// Rows

export interface PlayItem {
  item_id: string;
  provider: string;
  media_type: string;
  name: string;
  uri?: string;
}

/** The same song is known by its uri, and by its type and name when the ids differ. */
export const itemKey = (i: PlayItem) =>
  `${i.media_type}:${i.provider}:${i.item_id}`;
export const nameKey = (i: PlayItem) =>
  `${i.media_type}|${i.name.trim().toLocaleLowerCase()}`;

/** Where each song last played: by item key and by name key; names found in two rooms are left out. */
export interface RoomIndex {
  byKey: Map<string, string>;
  byName: Map<string, string>;
}

export function roomIndex(
  lists: { queueId: string; items: PlayItem[] }[],
  laterKeys: Set<string> = new Set(),
): RoomIndex {
  const byKey = new Map<string, string>();
  const byName = new Map<string, string | null>();
  for (const { queueId, items } of lists) {
    for (const item of items) {
      if (laterKeys.has(itemKey(item)) || laterKeys.has(nameKey(item)))
        continue;
      byKey.set(itemKey(item), queueId);
      const name = nameKey(item);
      const seen = byName.get(name);
      byName.set(name, seen === undefined || seen === queueId ? queueId : null);
    }
  }
  const names = new Map<string, string>();
  for (const [k, v] of byName) if (v) names.set(k, v);
  return { byKey, byName: names };
}

export interface Play<T extends PlayItem = PlayItem> {
  item: T;
  /** epoch seconds */
  time: number;
  /** the room's queue id; null when Music Assistant no longer knows it */
  room: string | null;
}

/**
 * Plays with their room: only the newest play of a song has one, as Music Assistant remembers
 * the room of a song's latest play only. `plays` must be newest first and complete from the top.
 */
export function withRooms<T extends PlayItem>(
  plays: { item: T; time: number }[],
  rooms: RoomIndex,
): Play<T>[] {
  const seen = new Set<string>();
  return plays.map(({ item, time }) => {
    const key = itemKey(item);
    const name = nameKey(item);
    const first = !seen.has(key) && !seen.has(name);
    seen.add(key);
    seen.add(name);
    const room = first
      ? (rooms.byKey.get(key) ?? rooms.byName.get(name) ?? null)
      : null;
    return { item, time, room };
  });
}

export interface HistoryRow<T extends PlayItem = PlayItem> {
  item: T;
  /** the newest time it played that day */
  time: number;
  /** every time it played that day, newest first */
  times: number[];
  room: string | null;
}

export interface HistoryDay<T extends PlayItem = PlayItem> {
  /** "2026-12-19", local */
  day: string;
  rows: HistoryRow<T>[];
}

export const dayOf = (time: number) => {
  const d = new Date(time * 1000);
  const p = (x: number) => String(x).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

/** Plays by day, newest first; a song played more than once a day is one row with all its times. */
export function groupByDay<T extends PlayItem>(
  plays: Play<T>[],
): HistoryDay<T>[] {
  const days: HistoryDay<T>[] = [];
  const rowsOfDay = new Map<string, Map<string, HistoryRow<T>>>();
  const dayOfRows = new Map<string, HistoryDay<T>>();
  for (const play of plays) {
    const day = dayOf(play.time);
    let rows = rowsOfDay.get(day);
    if (!rows) {
      rows = new Map();
      rowsOfDay.set(day, rows);
      const fresh: HistoryDay<T> = { day, rows: [] };
      dayOfRows.set(day, fresh);
      days.push(fresh);
    }
    const key = nameKey(play.item);
    const row = rows.get(key);
    if (row) {
      row.times.push(play.time);
      row.room ??= play.room;
    } else {
      const fresh: HistoryRow<T> = {
        item: play.item,
        time: play.time,
        times: [play.time],
        room: play.room,
      };
      rows.set(key, fresh);
      dayOfRows.get(day)?.rows.push(fresh);
    }
  }
  return days;
}

/** Case and accents do not matter; every word must be in the title or an artist. */
export function matches(
  query: string,
  title: string,
  artists: string[],
): boolean {
  const fold = (s: string) =>
    s.normalize("NFKD").replace(/\p{M}/gu, "").toLocaleLowerCase();
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const text = fold([title, ...artists].join(" "));
  return words.every((w) => text.includes(w));
}
