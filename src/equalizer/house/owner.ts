// Who started what a speaker plays. Music Assistant notes the user on every queue item
// (`userid`, not in the frontend's types yet). Claude AI, 2026-12-20.
import { api } from "@/plugins/api";
import { resolvePlayerQueue } from "@/plugins/api/helpers";
import {
  PlaybackState,
  type QueueItem,
  type UserSummary,
} from "@/plugins/api/interfaces";
import { store } from "@/plugins/store";

type WithUser = QueueItem & { userid?: string | null };

/** The user behind what the speaker plays now; null when it plays nothing or nobody is noted. */
export function playingUser(playerId: string): string | null {
  const player = api.players[playerId];
  if (!player || player.playback_state !== PlaybackState.PLAYING) return null;
  const item = resolvePlayerQueue(player)?.current_item as
    WithUser | null | undefined;
  return item?.userid ?? null;
}

/** True when someone other than the signed-in user plays on the speaker. */
export function someoneElse(playerId: string): boolean {
  const user = playingUser(playerId);
  return !!user && user !== store.currentUser?.user_id;
}

let names: Promise<UserSummary[]> | null = null;
/** The users every member may see (the share candidates, the signed-in user included), asked
 *  once; empty when they cannot be read. */
export function knownUsers(): Promise<UserSummary[]> {
  names ??= api.getShareCandidates().catch(() => []);
  return names;
}

/** The name to show for a user id; null when it is not known. */
export async function userName(userId: string): Promise<string | null> {
  const user = (await knownUsers()).find((u) => u.user_id === userId);
  return user ? user.display_name || user.username : null;
}
