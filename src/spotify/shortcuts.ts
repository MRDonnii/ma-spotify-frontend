import { api } from "@/plugins/api";
import {
  type ItemMapping,
  type MediaItemType,
  MediaType,
  SortDirection,
  SortField,
} from "@/plugins/api/interfaces";
import { RECENT_CONTEXT_TYPES, fetchRecents } from "./recents";

/*
 * The shortcut tiles at the top of Home, picked like Spotify's: what the user
 * keeps coming back to, mixed with what was started last. Never single tracks,
 * and from every music source alike (streaming services, local files, Music
 * Assistant's own playlists), because the play history covers them all.
 */

type ShortcutItem = MediaItemType | ItemMapping;

const HISTORY_DAYS = 90;
const HISTORY_LIMIT = 200;
/** A start counts half as much for every this many starts after it. */
const HALF_LIFE_STARTS = 30;
/** The last things started always get a tile, however new they are. */
const NEWEST_KEPT = 3;
const DAY_SECONDS = 86_400;

/** The same playlist can be known under several ids, e.g. a renewed mix. */
export function shortcutKey(item: ShortcutItem): string {
  return `${item.media_type}:${item.name.trim().toLowerCase()}`;
}

const isShortcut = (item: ShortcutItem) =>
  RECENT_CONTEXT_TYPES.includes(item.media_type) &&
  !("available" in item && item.available === false);

/**
 * Rank a play history by habit.
 *
 * @param history What was started, newest first, one entry per start.
 * @param limit The most items to return.
 */
export function rankShortcuts(
  history: ItemMapping[],
  limit: number,
): ItemMapping[] {
  const entries = new Map<string, { item: ItemMapping; score: number }>();
  history.filter(isShortcut).forEach((item, index) => {
    const score = 0.5 ** (index / HALF_LIFE_STARTS);
    const entry = entries.get(shortcutKey(item));
    // the newest start comes first, and its id is the one that still works
    if (entry) entry.score += score;
    else entries.set(shortcutKey(item), { item, score });
  });
  const newestFirst = [...entries.values()];
  const byHabit = [...newestFirst].sort((a, b) => b.score - a.score);
  const chosen = new Set(newestFirst.slice(0, Math.min(NEWEST_KEPT, limit)));
  for (const entry of byHabit) {
    if (chosen.size >= limit) break;
    chosen.add(entry);
  }
  return byHabit.filter((entry) => chosen.has(entry)).map(({ item }) => item);
}

/** Add items that are not there yet, until there are `limit`. */
export function fillShortcuts(
  shortcuts: ShortcutItem[],
  extra: ShortcutItem[],
  limit: number,
): ShortcutItem[] {
  const seen = new Set(shortcuts.map(shortcutKey));
  const result = [...shortcuts];
  for (const item of extra) {
    if (result.length >= limit) break;
    if (!isShortcut(item) || seen.has(shortcutKey(item))) continue;
    seen.add(shortcutKey(item));
    result.push(item);
  }
  return result;
}

async function fetchHistory(): Promise<ItemMapping[]> {
  const after = Math.floor(Date.now() / 1000) - HISTORY_DAYS * DAY_SECONDS;
  try {
    return await api.sendCommand<ItemMapping[]>(
      "statistics/play_history",
      {
        limit: HISTORY_LIMIT,
        media_types: RECENT_CONTEXT_TYPES,
        played_after_timestamp: after,
      },
      { suppressGlobalError: true },
    );
  } catch {
    // a server without the play history: the recents below take over, and
    // report it if the server cannot be reached at all
    return [];
  }
}

/**
 * The shortcuts for the signed-in user. Someone who has not played much yet
 * gets the rest from the recents and then from the library's playlists.
 *
 * @param limit The number of tiles to fill.
 */
export async function fetchShortcuts(limit: number): Promise<ShortcutItem[]> {
  let shortcuts: ShortcutItem[] = rankShortcuts(await fetchHistory(), limit);
  if (shortcuts.length < limit) {
    shortcuts = fillShortcuts(shortcuts, await fetchRecents(limit * 3), limit);
  }
  if (shortcuts.length < limit) {
    const playlists = await api.getLibraryPlaylists(
      undefined,
      undefined,
      limit * 2,
      0,
      SortField.LAST_PLAYED,
      SortDirection.DESC,
    );
    shortcuts = fillShortcuts(shortcuts, playlists, limit);
  }
  return shortcuts;
}

/** Whether a queue plays from this item, by id or (another id) by name. */
export function isPlayingFrom(
  sources: ItemMapping[] | undefined,
  item: ShortcutItem,
): boolean {
  return !!sources?.some(
    (source) =>
      (!!source.uri && source.uri === item.uri) ||
      shortcutKey(source) === shortcutKey(item),
  );
}
