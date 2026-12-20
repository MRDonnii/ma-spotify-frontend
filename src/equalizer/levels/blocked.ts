// Why a room cannot be checked right now, and whether its adjustment is heard in a group.
// Claude AI, 2026-12-20.
import { PlayerFeature, type Player } from "@/plugins/api/interfaces";
import { leadsOthers } from "../speakers";
import { volumeBy } from "./volumeHold";

/** An i18n key under equalizer.levels.blocked, or null. */
export type Blocked = "offline" | "no_volume" | "grouped" | "muted" | null;

export function blocked(p: Player | undefined): Blocked {
  if (!p?.available) return "offline";
  if (volumeBy(p) === "nobody") return "no_volume";
  // the sweep would play in the other rooms too, or not here at all
  if (
    leadsOthers(p) ||
    (p.synced_to && p.synced_to !== p.player_id) ||
    p.active_group
  )
    return "grouped";
  return p.volume_muted ? "muted" : null;
}

/** Whether the group a speaker plays in right now goes past Music Assistant's DSP, and with it
 *  past the adjustment (the server's rule: helpers/audio.py is_grouping_preventing_dsp). How a
 *  speaker that is in no group would be grouped is not known beforehand. */
export function groupSkipsDsp(
  p: Player,
  players: Record<string, Player>,
): boolean {
  const leader =
    p.synced_to && p.synced_to !== p.player_id ? players[p.synced_to] : p;
  return (
    !!leader &&
    leadsOthers(leader) &&
    !leader.supported_features?.includes(PlayerFeature.MULTI_DEVICE_DSP)
  );
}
