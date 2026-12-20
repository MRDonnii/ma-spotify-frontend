// The rooms of "who plays where": one per speaker or active group, with the speakers that play
// along under it. Pure, so it is tested without a server. Claude AI, 2026-12-20.
import { getGroupedWithPlayerId, isSpeakerPlayer } from "@/helpers/players";
import {
  PlaybackState,
  PlayerType,
  type Player,
} from "@/plugins/api/interfaces";

export type RoomState = "playing" | "paused" | "idle" | "off" | "unavailable";

export interface WhoRoom {
  player: Player;
  /** the speakers that play along with it right now */
  members: Player[];
  state: RoomState;
}

export function roomState(player: Player): RoomState {
  if (!player.available) return "unavailable";
  if (player.playback_state === PlaybackState.PLAYING) return "playing";
  if (player.playback_state === PlaybackState.PAUSED) return "paused";
  if (player.powered === false) return "off";
  return "idle";
}

const shown = (p: Player) => p.enabled !== false && !p.hide_in_ui;
const active = (s: RoomState) => s === "playing" || s === "paused";
const RANK: Record<RoomState, number> = {
  playing: 0,
  paused: 1,
  idle: 2,
  off: 2,
  unavailable: 3,
};

/** Every room: what plays first, then the quiet ones, the unavailable last; by name within. */
export function whoRooms(players: Record<string, Player>): WhoRoom[] {
  const list = Object.values(players).filter(shown);
  const leaderOf = (p: Player): Player | undefined => {
    const id = getGroupedWithPlayerId(p);
    const leader = id && id !== p.player_id ? players[id] : undefined;
    return leader && shown(leader) ? leader : undefined;
  };
  const rooms = list
    .filter((p) => !leaderOf(p))
    .map((p) => ({
      player: p,
      members: list
        .filter((m) => leaderOf(m)?.player_id === p.player_id)
        .sort(byName),
      state: roomState(p),
    }))
    // a group player is a room only while it plays or holds speakers
    .filter(
      (r) =>
        isSpeakerPlayer(r.player) ||
        (r.player.type === PlayerType.GROUP &&
          (active(r.state) || r.members.length > 0)),
    );
  return rooms.sort(
    (a, b) => RANK[a.state] - RANK[b.state] || byName(a.player, b.player),
  );
}

function byName(a: Player, b: Player) {
  return (a.name || "").localeCompare(b.name || "");
}
