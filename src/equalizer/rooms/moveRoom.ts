// A speaker that has got a new id: Music Assistant gives it one when an update replaces the
// player or two are merged, and when it is set up again. Its DSP follows it on the server, what
// is saved here does not. Claude AI, 2026-12-20.
import type { Player } from "@/plugins/api/interfaces";
import { activeEq } from "./activeVersion";
import { playedBy } from "./applyRoom";
import { mergeRoom } from "./backup";
import { soundsSame } from "./chain";
import {
  emptyRoom,
  newId,
  roomEntries,
  type Room,
  type RoomsState,
} from "./roomData";

const holdsSomething = (room: Room) =>
  !!room.before || roomEntries(room).length > 0;

/** Saved rooms that the server says were this speaker's, under an id nothing else has now. */
export const formerRooms = (
  player: Player,
  state: RoomsState,
  players: Record<string, Player>,
): string[] =>
  (player.legacy_ids ?? []).filter(
    (id) =>
      id !== player.player_id &&
      !players[id] &&
      !!state.rooms[id] &&
      holdsSomething(state.rooms[id]),
  );

/** Everything saved under one id, moved to another one of the same speaker. Nothing is dropped,
 *  not even when the list gets longer than usual. `name` is for an EQ from before the first
 *  measurement under the new id, when there is an older "before" already. */
export function moveRoom(
  state: RoomsState,
  from: string,
  to: string,
  name: string,
): RoomsState {
  const old = state.rooms[from];
  if (!old || from === to) return state;
  const here = state.rooms[to] ?? emptyRoom();
  const incoming: Room = {
    ...old,
    versions: old.versions.map((v) =>
      v.model.room === from ? { ...v, model: { ...v.model, room: to } } : v,
    ),
  };
  let room: Room = {
    ...incoming,
    ...mergeRoom(here, incoming, true),
    imported: here.imported,
  };
  if (here.before && old.before) {
    const [first, later] = [here.before, old.before].sort((a, b) =>
      a.date.localeCompare(b.date),
    );
    room = { ...room, before: first };
    if (
      !soundsSame(later.config, first.config) &&
      activeEq(later.config, room, []).kind === "changed"
    ) {
      const n = room.counter + 1;
      room = {
        ...room,
        counter: n,
        versions: [
          ...room.versions,
          { id: newId(), n, date: later.date, name, ...playedBy(later.config) },
        ],
      };
    }
  }
  const { [from]: _moved, ...others } = state.rooms;
  return {
    ...state,
    rooms: {
      ...others,
      [to]: room,
      // the older format still has its measurement under the old id: not taken over again
      ...(old.imported === undefined
        ? {}
        : { [from]: { ...emptyRoom(), imported: old.imported } }),
    },
  };
}
