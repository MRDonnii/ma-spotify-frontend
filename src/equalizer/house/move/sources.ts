// Where the music can move from and to. A queue moves with Music Assistant's transfer: the target
// takes its items, position and settings, and the old room stops. Claude AI, 2026-12-20.
import { isBuiltinPlayer, isSelectablePlayer } from "@/helpers/players";
import { isQueueTransferTarget } from "@/helpers/queue_transfer";
import { resolvePlayerQueue } from "@/plugins/api/helpers";
import {
  PlaybackState,
  type Player,
  type PlayerQueue,
} from "@/plugins/api/interfaces";

export interface MoveSource {
  /** the room the music plays in */
  player: Player;
  queue: PlayerQueue;
}

const follows = (p: Player) => !!p.synced_to && p.synced_to !== p.player_id;
const byName = (a: Player, b: Player) =>
  (a.name || "").localeCompare(b.name || "");

/** The rooms that play something that can move to the target: one per queue, the room that
 *  leads it, and never the target itself. */
export function moveSources(
  target: Player,
  players: Record<string, Player>,
): MoveSource[] {
  const seen = new Set<string>();
  return Object.values(players)
    .filter(
      (p) =>
        p.player_id !== target.player_id &&
        p.playback_state === PlaybackState.PLAYING &&
        !follows(p) &&
        !p.active_group &&
        (!p.hide_in_ui || isBuiltinPlayer(p)),
    )
    .sort(byName)
    .flatMap((player) => {
      const queue = resolvePlayerQueue(player);
      if (
        !queue?.current_item ||
        seen.has(queue.queue_id) ||
        !isQueueTransferTarget(target, player, queue)
      )
        return [];
      seen.add(queue.queue_id);
      return [{ player, queue }];
    });
}

/** What plays on a player that can be moved: its leader's queue when it follows one. */
export function movable(
  player: Player | undefined,
  players: Record<string, Player>,
): MoveSource | null {
  const leader =
    player && follows(player) ? players[player.synced_to as string] : player;
  const queue = leader && resolvePlayerQueue(leader);
  return leader && queue?.current_item ? { player: leader, queue } : null;
}

/** The rooms the music on a player can move to. */
export function moveTargets(
  from: MoveSource,
  players: Record<string, Player>,
): Player[] {
  return Object.values(players)
    .filter(
      (p) =>
        isSelectablePlayer(p) &&
        p.player_id !== from.player.player_id &&
        isQueueTransferTarget(p, from.player, from.queue),
    )
    .sort(byName);
}
