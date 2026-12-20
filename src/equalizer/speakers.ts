// Which speakers can play the EQ, and when grouping keeps Music Assistant from running it.
// Mirrors the server's rule (helpers/audio.py is_grouping_preventing_dsp): a speaker that
// leads a group of other devices only runs DSP when it supports multi-device DSP, and a
// speaker that follows another one plays that leader's audio. Claude AI, 2026-11-22.
import { isSpeakerPlayer } from "@/helpers/players";
import { PlayerFeature, type Player } from "@/plugins/api/interfaces";

/** Why the EQ does not play right now (an i18n key under equalizer.group), or null. */
export type GroupNote = "leads_group" | "follows" | null;

/** The speakers the EQ can be put on: real players, not groups. */
export function eqCandidates(players: Player[]): Player[] {
  return players
    .filter((p) => isSpeakerPlayer(p) && p.enabled !== false && !p.hide_in_ui)
    .sort((a, b) => (a.name || "").localeCompare(b.name || ""));
}

export { roomPage } from "./roomPath";

const otherMembers = (player: Player) =>
  (player.group_members ?? []).filter((id) => id !== player.player_id);
/** Whether other speakers play along with this one. */
export const leadsOthers = (player: Player) => otherMembers(player).length > 0;

/** The speaker whose EQ is heard on a player: the leader when it follows one. */
export function eqSpeaker(
  player: Player | undefined,
  players: Record<string, Player>,
): Player | undefined {
  if (!player) return undefined;
  const leader =
    player.synced_to && player.synced_to !== player.player_id
      ? players[player.synced_to]
      : player;
  return isSpeakerPlayer(leader) ? leader : undefined;
}

export function groupNote(player: Player): GroupNote {
  if (player.synced_to && player.synced_to !== player.player_id)
    return "follows";
  if (
    leadsOthers(player) &&
    !player.supported_features?.includes(PlayerFeature.MULTI_DEVICE_DSP)
  ) {
    return "leads_group";
  }
  return null;
}
