// The tries of one speaker: each is a measurement, what was done before it, and where the
// speaker stood. Pure data, also how it is stored. Claude AI, 2026-12-20.
import {
  archiveRoom,
  newId,
  packRooms,
  pruneRoom,
  readRooms,
  type Room,
  type RoomMeasurement,
} from "../rooms/roomData";

export const NOTE_LENGTH = 40;
/** Kept per speaker. Beyond it the oldest goes, but never the first or the best. */
export const MAX_TRIES = 24;

export interface Try {
  /** that of its measurement */
  id: string;
  /** Try 1, 2 …; never used twice */
  n: number;
  note: string;
  /** the first try made with the speaker in this very place */
  place: string;
  measurement: RoomMeasurement;
}
export interface Moves {
  counter: number;
  tries: Try[];
  /** the place the speaker stands in, also when the try made there is deleted */
  now?: string;
  /** the place the room's versions that are not set apart fit: where it all began, until an
   *  EQ is made from another */
  fits?: string;
  /** the speaker has gone to another room since */
  elsewhere?: boolean;
}
export type AllMoves = Record<string, Moves>;

export const noMoves = (): Moves => ({ counter: 0, tries: [] });

/** `at` is a try the speaker stands exactly as it did in; left out when it was moved. */
export function addTry(
  moves: Moves,
  measurement: RoomMeasurement,
  note: string,
  at?: string | null,
  keep?: string | null,
): Moves {
  if (moves.tries.some((t) => t.id === measurement.id)) return moves;
  const n = moves.counter + 1;
  const place = moves.tries.find((t) => t.id === at)?.place ?? measurement.id;
  const tries = [
    ...moves.tries,
    { id: measurement.id, n, note: cleanNote(note), place, measurement },
  ];
  while (tries.length > MAX_TRIES) {
    const oldest = tries.findIndex(
      (t, i) => i > 0 && i < tries.length - 1 && t.id !== keep,
    );
    tries.splice(oldest, 1);
  }
  return {
    ...moves,
    counter: n,
    tries,
    now: place,
    fits: moves.fits ?? tries[0].place,
  };
}
/** An EQ was made from the try measured in `place`. */
export const usedPlace = (moves: Moves, place: string): Moves => ({
  ...moves,
  fits: place,
});

export const cleanNote = (text: string) =>
  text.replace(/\s+/g, " ").trim().slice(0, NOTE_LENGTH);

export const renameTry = (moves: Moves, id: string, note: string): Moves => ({
  ...moves,
  tries: moves.tries.map((t) =>
    t.id === id ? { ...t, note: cleanNote(note) } : t,
  ),
});
export const removeTry = (moves: Moves, id: string): Moves => ({
  ...moves,
  tries: moves.tries.filter((t) => t.id !== id),
});

// ---------- stored: the measurements in the form the rooms use ----------
type Raw = Record<string, unknown>;
const asRecord = (v: unknown): Raw =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Raw) : {};

export function readMoves(stored: unknown): AllMoves {
  const out: AllMoves = {};
  for (const [id, raw] of Object.entries(asRecord(asRecord(stored).rooms))) {
    const room = asRecord(raw);
    const list = (Array.isArray(room.tries) ? room.tries : []).map(asRecord);
    const tries = list.flatMap((t): Try[] => {
      const measurement = readRooms({
        rooms: { x: { measurements: [t.measurement] } },
      }).rooms.x.measurements[0];
      return measurement && Number(t.n) > 0
        ? [
            {
              id: measurement.id,
              n: Number(t.n),
              note: cleanNote(String(t.note ?? "")),
              place: String(t.place || measurement.id),
              measurement,
            },
          ]
        : [];
    });
    out[id] = {
      counter: Math.max(Number(room.counter) || 0, ...tries.map((t) => t.n)),
      tries,
      ...(typeof room.now === "string" ? { now: room.now } : {}),
      ...(typeof room.fits === "string" ? { fits: room.fits } : {}),
      ...(room.elsewhere === true ? { elsewhere: true } : {}),
    };
  }
  return out;
}

export function packMoves(all: AllMoves): unknown {
  return {
    v: 1,
    rooms: Object.fromEntries(
      Object.entries(all)
        .filter(([, moves]) => moves.tries.length)
        .map(([id, moves]) => {
          const packed = packRooms({
            mics: {},
            rooms: {
              x: {
                counter: 0,
                versions: [],
                measurements: moves.tries.map((t) => t.measurement),
              },
            },
          }) as { rooms: { x: { measurements: unknown[] } } };
          return [
            id,
            {
              ...moves,
              tries: moves.tries.map(({ id: _id, ...t }, i) => ({
                ...t,
                measurement: packed.rooms.x.measurements[i],
              })),
            },
          ];
        }),
    ),
  };
}

// ---------- the room afterwards ----------
/** The measurement a chosen try adds to the room: a copy of its own, named after the try. */
export const roomMeasurement = (t: Try): RoomMeasurement => ({
  ...t.measurement,
  id: newId(),
  ...(t.note ? { name: t.note } : {}),
});

/** What was measured where the speaker stood before is set apart; the version made from
 *  `measurementId` stays. */
export function setApartOlder(room: Room, measurementId: string): Room {
  const stays = room.versions.find((v) => v.measurementId === measurementId);
  if (!stays) return room;
  const old = archiveRoom({
    ...room,
    versions: room.versions.filter((v) => v !== stays),
    measurements: room.measurements.filter((m) => m.id !== measurementId),
  });
  return pruneRoom(
    {
      ...old,
      versions: [...old.versions, stays],
      measurements: [
        ...old.measurements,
        ...room.measurements.filter((m) => m.id === measurementId),
      ],
    },
    stays.id,
  );
}
