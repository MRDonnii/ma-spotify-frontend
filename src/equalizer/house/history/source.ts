// What the history asks Music Assistant: its play history (the signed-in user's own, newest
// first), the rooms' "recently played" lists and the songs themselves for their artists.
// Claude AI, 2026-12-20.
import { api } from "@/plugins/api";
import {
  MediaType,
  type ItemMapping,
  type MediaItemType,
} from "@/plugins/api/interfaces";
import { itemKey, type CountAfter, type PlayItem } from "./timeline";

/** The most a list asks for at once (the server's own limit is 500). */
export const PAGE = 50;
const ROOM_LIST = 500;
const PARALLEL = 6;

/** Media types that have a room in "recently played"; the history itself has all. */
const ROOM_TYPES = [
  MediaType.TRACK,
  MediaType.PODCAST_EPISODE,
  MediaType.AUDIOBOOK,
  MediaType.RADIO,
];

// a few requests at a time, so finding the times does not flood the connection
let running = 0;
const waiting: (() => void)[] = [];
async function limited<T>(task: () => Promise<T>): Promise<T> {
  if (running >= PARALLEL) await new Promise<void>((r) => waiting.push(r));
  running++;
  try {
    return await task();
  } finally {
    running--;
    waiting.shift()?.();
  }
}

/** One page of the signed-in user's plays, newest first, optionally only after a moment. */
export function historyPage(
  offset: number,
  limit: number,
  after?: number | null,
): Promise<ItemMapping[]> {
  return limited(() =>
    api.sendCommand<ItemMapping[] | null>(
      "statistics/play_history",
      {
        offset,
        limit,
        ...(after != null
          ? { played_after_timestamp: Math.max(0, after) }
          : {}),
      },
      { suppressGlobalError: true },
    ),
  ).then((r) => r ?? []);
}

export const countAfter: CountAfter = async (after, offset, limit) =>
  (await historyPage(offset, limit, after)).length;

/** The songs whose latest play was in this room (queue), since a moment. */
export function roomItems(
  queueId: string | null,
  after: number | null,
): Promise<ItemMapping[]> {
  return limited(() =>
    api.sendCommand<ItemMapping[] | null>(
      "music/recently_played_items",
      {
        limit: ROOM_LIST,
        media_types: ROOM_TYPES,
        fully_played_only: false,
        ...(queueId ? { queue_id: queueId } : {}),
        ...(after != null
          ? { played_after_timestamp: Math.max(0, after) }
          : {}),
      },
      { suppressGlobalError: true },
    ),
  ).then((r) => r ?? []);
}

/** Every queue that can have played something: the players and the queues the app knows. */
export function queueIds(): string[] {
  return [
    ...new Set([...Object.keys(api.players), ...Object.keys(api.queues)]),
  ];
}

export const itemUri = (i: PlayItem) =>
  i.uri || `${i.provider}://${i.media_type}/${i.item_id}`;

const full = new Map<string, Promise<MediaItemType | null>>();
/** The full song (with artists and album); null when it can not be found any more. */
export function fullItem(item: PlayItem): Promise<MediaItemType | null> {
  const key = itemKey(item);
  let found = full.get(key);
  if (!found) {
    found = limited(() => api.getItemByUri(itemUri(item))).catch(() => null);
    full.set(key, found);
  }
  return found;
}
