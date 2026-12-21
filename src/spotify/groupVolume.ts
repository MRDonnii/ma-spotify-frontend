import { isPlayerGrouped } from "@/helpers/player_grouping";
import { getPlayerDisplayName } from "@/helpers/players";
import {
  type Player,
  PLAYER_CONTROL_NONE,
  PlayerType,
} from "@/plugins/api/interfaces";

/**
 * Volume per speaker: the player whose group volume covers `player`, or
 * undefined when it plays on its own. That is the player itself when it leads
 * a group (or is a sync/universal group player), else the leader it is synced
 * to or the group player it is active in.
 */
export function resolveVolumeGroup(
  player: Player | undefined,
  players: Record<string, Player | undefined>,
): Player | undefined {
  if (!player) return undefined;
  if (isPlayerGrouped(player)) return player;
  for (const ownerId of [player.synced_to, player.active_group]) {
    if (!ownerId || ownerId === player.player_id) continue;
    const owner = players[ownerId];
    if (owner && isPlayerGrouped(owner)) return owner;
  }
  return undefined;
}

/**
 * The speakers of a group that have a volume of their own, by name. A group
 * player is a virtual player and is left out; a sync leader is one of the
 * speakers.
 */
export function groupVolumeMembers(
  group: Player,
  players: Record<string, Player | undefined>,
): Player[] {
  const ids = new Set(group.group_members);
  if (group.type !== PlayerType.GROUP) ids.add(group.player_id);
  return [...ids]
    .map((id) => players[id])
    .filter(
      (member): member is Player =>
        member?.available === true &&
        member.volume_control !== PLAYER_CONTROL_NONE,
    )
    .sort((left, right) =>
      getPlayerDisplayName(left).localeCompare(
        getPlayerDisplayName(right),
        undefined,
        { sensitivity: "base" },
      ),
    );
}

/** Whether a list card of this player has more than one speaker volume to show. */
export function hasSpeakerVolumes(
  player: Player,
  players: Record<string, Player | undefined>,
): boolean {
  if (!isPlayerGrouped(player)) return false;
  const minimum = player.type === PlayerType.GROUP ? 1 : 2;
  return groupVolumeMembers(player, players).length >= minimum;
}
