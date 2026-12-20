// The test files go through the speaker's own queue. Afterwards the queue stands where it did,
// and they are gone from it. The server only removes items after the one the queue stands on, so
// it is stepped back first; a step starts playing after a second, unless it is stopped before.
// Claude AI, 2026-12-20.
import { api } from "@/plugins/api";
import type { PlayerQueue, QueueItem } from "@/plugins/api/interfaces";
import { SILENCE, SWEEP_FILE } from "./sweep";

/** The item the queue stood on, or would have started with; null when it was empty. */
export type QueuePlace = { itemId: string } | null;

const NAMES = [SWEEP_FILE, SILENCE.file].map((f) => f.split("/").pop()!);
export const isTestItem = (item: QueueItem | null | undefined) => {
  const text = item ? JSON.stringify(item) : "";
  return NAMES.some((name) => text.includes(name));
};

const AROUND = 60;
const command = <T>(queue_id: string, name: string, args = {}) =>
  api.sendCommand<T>(
    `player_queues/${name}`,
    { queue_id, ...args },
    { suppressGlobalError: true },
  );
const getQueue = (id: string) => command<PlayerQueue>(id, "get");
/** The items around the current one, with the place of the first. */
async function around(queue: PlayerQueue) {
  const offset = Math.max(0, (queue.current_index ?? 0) - AROUND);
  const items = await command<QueueItem[]>(queue.queue_id, "items", {
    offset,
    limit: AROUND * 2,
  });
  return { offset, items };
}

/** Where the queue stands, before the first test file. Undefined when it is not known. */
export async function rememberQueue(
  playerId: string,
): Promise<QueuePlace | undefined> {
  try {
    const queue = await getQueue(playerId);
    if (!queue.items) return null;
    const { offset, items } = await around(queue);
    if (items.length === queue.items && items.every(isTestItem)) return null;
    // a test file of a measurement that was cut off does not count
    const at = (queue.current_index ?? -1) - offset;
    const music =
      items.slice(0, at + 1).findLast((i) => !isTestItem(i)) ??
      // nothing had been played yet: the music then starts where it would have
      items.slice(at + 1).find((i) => !isTestItem(i));
    return music ? { itemId: music.queue_item_id } : undefined;
  } catch {
    return undefined;
  }
}

/** The queue as it was, without the test files. The speaker is silent before and after. */
export async function tidyQueue(
  playerId: string,
  place: QueuePlace | undefined,
): Promise<void> {
  if (place === undefined) return;
  let queue = await getQueue(playerId);
  // the user has gone on to something else
  if (!isTestItem(queue.current_item)) return;
  if (!place) {
    await command(playerId, "clear");
    return;
  }
  const { offset, items } = await around(queue);
  const goal = items.findIndex((i) => i.queue_item_id === place.itemId);
  const current = (queue.current_index ?? 0) - offset;
  if (goal < 0) return;
  const step = goal > current ? "next" : "previous";
  // the first step back may only go to the start of the item
  let steps = Math.abs(current - goal) + 2;
  try {
    while (queue.current_item?.queue_item_id !== place.itemId && steps-- > 0) {
      await command(playerId, step);
      queue = await getQueue(playerId);
    }
  } finally {
    await api.queueCommandStop(playerId);
  }
  if (queue.current_item?.queue_item_id !== place.itemId) return;
  for (const item of items.slice(goal + 1).filter(isTestItem))
    await command(playerId, "delete_item", {
      item_id_or_index: item.queue_item_id,
    }).catch(() => undefined);
}
