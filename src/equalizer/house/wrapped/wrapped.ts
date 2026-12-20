// What "Wrapped" works out from Music Assistant's statistics: busiest day and hour, the top room
// and the fun facts. Pure, so it is tested without a server. Claude AI, 2026-12-20.
import { activityGrid, hourlyTotals } from "@/helpers/statistics_activity";
import type {
  StatisticsHeatmapPoint,
  StatisticsListeningTimeItem,
  StatisticsPeriod,
  StatisticsTopItemResult,
} from "@/plugins/api/interfaces";
import { nameKey, itemKey, type PlayItem } from "../history/timeline";

/** Where a period starts, as the server counts it: today from midnight, the others rolling. */
export function periodStart(period: StatisticsPeriod, now: Date): number {
  const s = Math.floor(now.getTime() / 1000);
  switch (period) {
    case "today":
      return Math.floor(
        new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() /
          1000,
      );
    case "week":
      return s - 7 * 86400;
    case "month":
      return s - 30 * 86400;
    case "year":
      return s - 365 * 86400;
    default:
      return 0;
  }
}

/** The index of the largest value; null when all are 0. */
export function peak(values: number[]): number | null {
  let best: number | null = null;
  values.forEach((v, i) => {
    if (v > 0 && (best === null || v > values[best])) best = i;
  });
  return best;
}

export interface Rhythm {
  /** 0 is Monday */
  weekday: number | null;
  hour: number | null;
  /** share of plays from 22:00 to 05:59, 0-1 */
  night: number;
  /** share of plays on Saturday and Sunday, 0-1 */
  weekend: number;
  total: number;
}

export function rhythm(points: StatisticsHeatmapPoint[]): Rhythm {
  const grid = activityGrid(points);
  const days = grid.map((row) => row.reduce((a, b) => a + b, 0));
  const hours = hourlyTotals(points);
  const total = days.reduce((a, b) => a + b, 0);
  const night = hours
    .filter((_, h) => h >= 22 || h < 6)
    .reduce((a, b) => a + b, 0);
  return {
    weekday: peak(days),
    hour: peak(hours),
    night: total ? night / total : 0,
    weekend: total ? (days[5] + days[6]) / total : 0,
    total,
  };
}

/** The room with the most different songs; null when none. */
export function topRoom(
  counts: { queueId: string; songs: number }[],
): { queueId: string; songs: number } | null {
  return counts.reduce<{ queueId: string; songs: number } | null>(
    (best, c) => (c.songs > 0 && (!best || c.songs > best.songs) ? c : best),
    null,
  );
}

/**
 * The songs last heard in a room, most played first: the counts come from the period's top list,
 * as the server counts plays per song but not per room.
 */
export function roomSongs<T extends PlayItem>(
  items: T[],
  top: StatisticsTopItemResult[],
  limit = 5,
): { item: T; plays: number }[] {
  const plays = new Map<string, number>();
  for (const t of top) {
    plays.set(itemKey(t.item), t.play_count);
    plays.set(
      nameKey(t.item),
      Math.max(plays.get(nameKey(t.item)) ?? 0, t.play_count),
    );
  }
  return items
    .map((item, order) => ({
      item,
      order,
      plays: plays.get(itemKey(item)) ?? plays.get(nameKey(item)) ?? 0,
    }))
    .sort((a, b) => b.plays - a.plays || a.order - b.order)
    .slice(0, limit)
    .map(({ item, plays: n }) => ({ item, plays: n }));
}

export interface Minutes {
  total: number;
  artists: number;
  /** the top artist's share of the minutes, 0-1 */
  topShare: number;
  topName: string | null;
}

export function minutes(items: StatisticsListeningTimeItem[]): Minutes {
  const total = items.reduce((a, i) => a + i.minutes, 0);
  const top = items.reduce<StatisticsListeningTimeItem | null>(
    (best, i) => (!best || i.minutes > best.minutes ? i : best),
    null,
  );
  return {
    total,
    artists: items.length,
    topShare: total && top ? top.minutes / total : 0,
    topName: top?.name ?? null,
  };
}

export interface Fact {
  /** i18n key under equalizer.house.wrapped.facts */
  key: string;
  args: (string | number)[];
}

/** A few short facts, only those the numbers carry. */
export function facts(m: Minutes, r: Rhythm, maxArtists: number): Fact[] {
  const out: Fact[] = [];
  const pct = (x: number) => Math.round(x * 100);
  if (m.artists > 1)
    out.push({
      key: m.artists >= maxArtists ? "artists_many" : "artists",
      args: [m.artists],
    });
  if (m.topName && m.topShare >= 0.05)
    out.push({ key: "top_share", args: [m.topName, pct(m.topShare)] });
  if (r.total >= 10 && r.night >= 0.1)
    out.push({ key: "night", args: [pct(r.night)] });
  if (r.total >= 10) out.push({ key: "weekend", args: [pct(r.weekend)] });
  if (m.total >= 120)
    out.push({ key: "films", args: [Math.round(m.total / 110)] });
  return out;
}
