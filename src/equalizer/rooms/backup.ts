// Everything about the rooms in one file, and back in again without losing anything that is
// there: what is missing is added by its id, nothing is replaced. Claude AI, 2026-12-20.
import {
  archiveRoom,
  emptyRoom,
  fromNewerApp,
  packRooms,
  pruneRoom,
  readRooms,
  roomEntries,
  type Room,
  type RoomsState,
} from "./roomData";

export const BACKUP_TYPE = "music-assistant-equalizer-rooms";

export function exportBackup(
  state: RoomsState,
  nameOf: (playerId: string) => string | undefined,
): string {
  const named: RoomsState = {
    ...state,
    rooms: Object.fromEntries(
      Object.entries(state.rooms).map(([id, room]) => {
        const name = nameOf(id) ?? room.name;
        return [id, name ? { ...room, name } : room];
      }),
    ),
  };
  return JSON.stringify(
    {
      type: BACKUP_TYPE,
      date: new Date().toISOString(),
      ...(packRooms(named) as object),
    },
    null,
    1,
  );
}

/** A backup made by a newer version of the app. */
export class NewerBackup extends Error {}

/** The rooms of a backup file; fails for any other file. */
export function parseBackup(text: string): RoomsState {
  const data = JSON.parse(text.replace(/^\uFEFF/, "")) as { type?: string };
  if (data?.type !== BACKUP_TYPE) throw new Error("not a backup");
  if (fromNewerApp(data)) throw new NewerBackup();
  return readRooms(data);
}

/** A room with what another copy of it has besides: added by id, numbers never used twice. */
export function mergeRoom(now: Room, from: Room, known: boolean): Room {
  const incoming = known ? from : archiveRoom(from);
  const has = new Set([...now.measurements, ...now.versions].map((x) => x.id));
  const taken = new Set(now.versions.map((v) => v.n));
  let counter = Math.max(now.counter, incoming.counter);
  const versions = incoming.versions
    .filter((v) => !has.has(v.id))
    .sort((a, b) => a.n - b.n)
    // a number this room has given to another version is not used twice
    .map((v) => (taken.has(v.n) ? { ...v, n: ++counter } : v));
  return {
    ...now,
    counter,
    before: now.before ?? incoming.before,
    name: now.name ?? incoming.name,
    measurements: [
      ...now.measurements,
      ...incoming.measurements.filter((m) => !has.has(m.id)),
    ],
    versions: [...now.versions, ...versions],
  };
}

/** What is saved, with a backup added. Rooms whose speaker is not here come in as archived.
 *  `keep` is the version in use in each room, which a full list never drops. */
export function mergeBackup(
  now: RoomsState,
  backup: RoomsState,
  isHere: (playerId: string) => boolean,
  keep: Record<string, string | undefined> = {},
): RoomsState {
  const rooms = { ...now.rooms };
  for (const [id, room] of Object.entries(backup.rooms))
    rooms[id] = pruneRoom(
      mergeRoom(rooms[id] ?? emptyRoom(), room, isHere(id)),
      keep[id],
    );
  return { ...now, rooms, mics: { ...backup.mics, ...now.mics } };
}

export interface BackupPreview {
  playerId: string;
  name?: string;
  here: boolean;
  /** entries that will be added */
  added: number;
  /** entries in the file that are there already */
  present: number;
  /** entries that find no place, as a room keeps only so many */
  dropped: number;
}

/** What an import would change, room by room. */
export function previewBackup(
  now: RoomsState,
  backup: RoomsState,
  isHere: (playerId: string) => boolean,
  keep: Record<string, string | undefined> = {},
): BackupPreview[] {
  const after = mergeBackup(now, backup, isHere, keep);
  return Object.entries(backup.rooms).map(([playerId, room]) => {
    const ids = (r?: Room) => new Set(r ? roomEntries(r).map((e) => e.id) : []);
    const before = ids(now.rooms[playerId]);
    const merged = ids(after.rooms[playerId]);
    const inFile = ids(room);
    const present = [...inFile].filter((id) => before.has(id)).length;
    const added = [...inFile].filter(
      (id) => !before.has(id) && merged.has(id),
    ).length;
    return {
      playerId,
      name: room.name,
      here: isHere(playerId),
      added,
      present,
      dropped: [...new Set([...inFile, ...before])].filter(
        (id) => !merged.has(id),
      ).length,
    };
  });
}
