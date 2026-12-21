import { api } from "@/plugins/api";
import { type ItemMapping, MediaType } from "@/plugins/api/interfaces";

/*
 * Spotify-style "recents" for the home header: the things the user started
 * (playlists, albums, artists, stations, podcasts, books), not every track
 * that played after them.
 *
 * The server writes a play history row for the container the user asked to
 * play (playlist, artist, genre, podcast, radio at once; an album when its
 * first track completes) with user_initiated = 1. The tracks that then play
 * from it get user_initiated = 0; a track the user picked on its own gets 1.
 * So one call with user_initiated_only gives exactly Spotify's list, newest
 * first and one row per item. Books and podcasts are always included, as the
 * server's own "Recently played" row does (their plays can come from a sync).
 */

/** What can be started as a whole. */
export const RECENT_CONTEXT_TYPES: MediaType[] = [
  MediaType.PLAYLIST,
  MediaType.ALBUM,
  MediaType.ARTIST,
  MediaType.RADIO,
  MediaType.PODCAST,
  MediaType.AUDIOBOOK,
  MediaType.GENRE,
];

/** Contexts plus what can also be started on its own. */
export const RECENT_TYPES: MediaType[] = [
  ...RECENT_CONTEXT_TYPES,
  MediaType.TRACK,
  MediaType.PODCAST_EPISODE,
];

const ALWAYS_INCLUDE: MediaType[] = [MediaType.PODCAST, MediaType.AUDIOBOOK];

function recentKey(item: ItemMapping): string {
  return item.uri || `${item.provider}://${item.media_type}/${item.item_id}`;
}

/**
 * Keep the first of each item, in order, up to `limit`.
 *
 * @param lists Lists in order of preference; earlier lists come first.
 * @param limit The most items to return.
 */
export function mergeRecents(
  lists: ItemMapping[][],
  limit: number,
): ItemMapping[] {
  const seen = new Set<string>();
  const result: ItemMapping[] = [];
  for (const list of lists) {
    for (const item of list) {
      if (result.length >= limit) return result;
      const key = recentKey(item);
      if (seen.has(key)) continue;
      seen.add(key);
      result.push(item);
    }
  }
  return result;
}

/** An older server that does not know the user_initiated filter. */
export function isMissingFilter(err: unknown): boolean {
  return err instanceof Error && /invalid parameter/i.test(err.message);
}

let filterSupported = true;

/** Forget that the server lacked the filter (tests, a server switch). */
export function resetRecentsSupport(): void {
  filterSupported = true;
}

/**
 * The last things the user started, newest first, without duplicates.
 *
 * One call on a current server. A server without the user_initiated filter
 * gets two calls: the contexts first, then filled up with tracks (it cannot
 * tell which tracks were started on their own).
 *
 * @param limit The number of shortcuts to fill.
 */
export async function fetchRecents(limit: number): Promise<ItemMapping[]> {
  if (filterSupported) {
    try {
      const items = await api.sendCommand<ItemMapping[]>(
        "music/recently_played_items",
        {
          limit,
          media_types: RECENT_TYPES,
          user_initiated_only: true,
          // a station, a skipped track or a book in progress is still recent
          fully_played_only: false,
          always_include_media_types: ALWAYS_INCLUDE,
        },
        { suppressGlobalError: true },
      );
      return mergeRecents([items], limit);
    } catch (err) {
      if (!isMissingFilter(err)) throw err;
      filterSupported = false;
    }
  }
  const [contexts, tracks] = await Promise.all([
    api.getRecentlyPlayedItems(limit, RECENT_CONTEXT_TYPES),
    api.getRecentlyPlayedItems(limit, [MediaType.TRACK]),
  ]);
  return mergeRecents([contexts, tracks], limit);
}
