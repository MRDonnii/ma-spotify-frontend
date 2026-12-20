// What is saved per player: the chosen speaker, the room with what is in it, and how far the
// user has come. Speakers, seat and room size are in whole centimetres as the guide measures
// them (layout.ts); furniture is in metres (roomplan/types.ts). Claude AI, 2026-12-20.
import type {
  Furniture,
  FurnitureKind,
  ListeningUse,
  Opening,
  Point,
  RoomPlan,
  Seat,
  Surfaces,
} from "../roomplan/types";
import { EAR_HEIGHT, ROOM_HEIGHT } from "../roomplan/types";
import { bestPlacement } from "./best";
import { SPEAKER_TYPES, speakerById, type SpeakerType } from "./catalogue";
import {
  allPlaces,
  cm,
  edgesOf,
  FURNITURE_KINDS,
  keepFurniture,
  keepOpening,
  MAX_THINGS,
  OPENING_KINDS,
  startRoom,
  type Place,
  type RoomStart,
} from "./furniture";
import {
  CEILING_LIMITS,
  clamp,
  distance,
  heading,
  HEIGHT_LIMITS,
  keepInside,
  measure,
  ROOM_LIMITS,
  startLayout,
  type Layout,
  type Measure,
  type RoomSize,
  type Spot,
} from "./layout";
import { resolveSpeaker, type Speaker, type SpeakerChoice } from "./resolve";

export interface Placement {
  speaker: SpeakerChoice;
  /** one kind of small speaker, two of them */
  asPair: boolean;
  /** the two are moved together, as mirror images */
  mirrored: boolean;
  /** the steps ticked off */
  done: number[];
  layout: Layout;
  /** the place in the furniture that the main seat is; none: it stands free */
  mainPlace?: string;
  furniture: Furniture[];
  openings: Opening[];
  surfaces: Surfaces;
  /** people are all over the room: no seat matters the most */
  everywhere: boolean;
  /** how many measurements the user wants; none: as many as recommended */
  micCount?: number;
  /** measuring points moved by hand, by their number (from 0) */
  mics: Record<number, Point>;
}

export const NO_SURFACES: Surfaces = {
  floor: "unknown",
  walls: "unknown",
  ceiling: "unknown",
};
/** In the order they are offered. */
export const SURFACE_KINDS: { [K in keyof Surfaces]: Surfaces[K][] } = {
  floor: ["unknown", "wood", "tiles", "concrete", "carpet"],
  walls: ["unknown", "plaster", "brick", "wood", "panels"],
  ceiling: ["unknown", "plaster", "concrete", "wood", "panels"],
};
export const MAX_MICS = 12;
const NAME_LENGTH = 40;
const OWN_LIMITS = { min: 1, max: 300 };
const HZ_LIMITS = { min: 10, max: 500 };

export function newPlacement(speaker: SpeakerChoice): Placement {
  return {
    speaker,
    asPair: false,
    mirrored: true,
    done: [],
    layout: startLayout(resolveSpeaker(speaker)!),
    furniture: [],
    openings: [],
    surfaces: NO_SURFACES,
    everywhere: false,
    mics: {},
  };
}

/** Another speaker in the same room: the room and the seat stay, the steps start over. */
export function withSpeaker(
  p: Placement,
  speaker: SpeakerChoice,
  asPair = p.asPair,
): Placement {
  const s = resolveSpeaker(speaker, asPair)!;
  const before = resolveSpeaker(p.speaker, p.asPair)!;
  const fresh = startLayout(s, p.layout.room);
  return tidy({
    ...p,
    speaker,
    asPair,
    done: [],
    layout: {
      ...fresh,
      seat: p.layout.seat,
      // the same number of speakers stay where they are
      speakers: s.pair === before.pair ? p.layout.speakers : fresh.speakers,
      ...(s.pair ? {} : { height: p.layout.height ?? fresh.height }),
    },
  });
}

const space = (layout: Layout) => ({
  width: layout.room.width / 100,
  depth: layout.room.length / 100,
});
export const roomSpace = (p: Placement) => space(p.layout);

/** Everything inside the room, and the main seat where its furniture is. */
export function tidy(p: Placement): Placement {
  const s = resolveSpeaker(p.speaker, p.asPair)!;
  const room = space(p.layout);
  const furniture = p.furniture.map((f) => keepFurniture(f, room));
  const { mainPlace, ...rest } = p;
  const main = allPlaces(furniture).find((x) => x.id === mainPlace);
  return {
    ...rest,
    furniture,
    openings: p.openings.map((o) => keepOpening(o, room)),
    layout: keepInside(
      main
        ? { ...p.layout, seat: { x: main.x * 100, y: main.y * 100 } }
        : p.layout,
      s,
    ),
    ...(main ? { mainPlace: main.id } : {}),
  };
}

/** what stands this close to a wall goes with it when the room grows */
const AT_WALL_M = 0.03;
/** Another room size: speakers and seat stay in the middle, and what stood against the far
 *  walls still does. */
export function withRoomSize(p: Placement, room: RoomSize): Placement {
  const old = roomSpace(p);
  const dx = room.width - p.layout.room.width;
  const dy = (room.length - p.layout.room.length) / 100;
  const pair = p.layout.speakers.length > 1;
  const middle = <T extends { x: number }>(at: T): T => ({
    ...at,
    x: at.x + dx / 2,
  });
  return tidy({
    ...p,
    layout: {
      ...p.layout,
      room,
      speakers: pair ? p.layout.speakers.map(middle) : p.layout.speakers,
      seat: pair ? middle(p.layout.seat) : p.layout.seat,
    },
    furniture: p.furniture.map((f) => {
      const { right, bottom } = edgesOf(f);
      return {
        ...f,
        x: old.width - right < AT_WALL_M ? f.x + dx / 100 : f.x,
        y: old.depth - bottom < AT_WALL_M ? f.y + dy : f.y,
      };
    }),
  });
}

/** A ready-made room in place of the furniture that is there. */
export function withRoomStart(p: Placement, start: RoomStart): Placement {
  const { size, furniture, openings, surfaces, main } = startRoom(start);
  const resized = withRoomSize(
    { ...p, furniture: [], openings: [] },
    {
      ...p.layout.room,
      width: Math.round(size.width * 100),
      length: Math.round(size.depth * 100),
    },
  );
  return tidy({
    ...resized,
    furniture,
    openings,
    surfaces: { ...p.surfaces, ...surfaces },
    mics: {},
    everywhere: !main,
    ...(main ? { mainPlace: main } : {}),
  });
}

// ---------- as the rest of the module sees it ----------
const SOFA_SEATS = 4;
const SOFAS: FurnitureKind[] = ["sofa", "cornerSofa", "bed"];

/** Where people listen, from the furniture and what the user said. */
export function listeningUse(p: Placement, places: Place[]): ListeningUse {
  if (p.everywhere) return "everywhere";
  const main = places.find((x) => x.id === p.mainPlace);
  if (places.length <= 1) return "chair";
  const own = main
    ? places.filter((x) => x.furnitureId === main.furnitureId)
    : [];
  return main &&
    SOFAS.includes(main.kind) &&
    places.length === own.length &&
    own.length <= SOFA_SEATS
    ? "sofa"
    : "several";
}

/** The main seat first, then the others by how near they are to it. */
export function seatsOf(p: Placement): (Seat & { place?: Place })[] {
  const at = { x: p.layout.seat.x / 100, y: p.layout.seat.y / 100 };
  const places = allPlaces(p.furniture);
  const main = places.find((x) => x.id === p.mainPlace);
  const others = places
    .filter((x) => x !== main)
    .sort((a, b) => distance(a, at) - distance(b, at));
  const seat = (place: Place, i: number) => ({
    id: place.id,
    x: place.x,
    y: place.y,
    priority: i + 1,
    earHeight: place.earHeight,
    furnitureId: place.furnitureId,
    place,
  });
  return main
    ? [main, ...others].map(seat)
    : [
        { id: "main", ...at, priority: 1, earHeight: EAR_HEIGHT },
        ...others.map((x, i) => seat(x, i + 1)),
      ];
}

/** The room in the shape everything else uses. */
export function toRoomPlan(p: Placement): RoomPlan {
  const { layout } = p;
  return {
    room: {
      ...space(layout),
      height: layout.room.height ? layout.room.height / 100 : ROOM_HEIGHT,
      openings: p.openings,
      surfaces: p.surfaces,
    },
    furniture: p.furniture,
    speakers: layout.speakers.map((s, i) => ({
      id: String(i),
      x: s.x / 100,
      y: s.y / 100,
      // a heading to the right is counter-clockwise for something that faces down
      rotation: (360 - Math.round(heading(layout, i))) % 360,
      ...(layout.height && layout.speakers.length < 2
        ? { height: layout.height / 100 }
        : {}),
    })),
    seats: seatsOf(p).map(({ place: _place, ...seat }) => seat),
    use: listeningUse(p, allPlaces(p.furniture)),
  };
}

// ---------- reading what is stored ----------
type Raw = Record<string, unknown>;
const record = (v: unknown): Raw =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Raw) : {};
const list = (v: unknown) => (Array.isArray(v) ? v : []);
const number = (v: unknown, fallback = 0) =>
  typeof v === "number" && Number.isFinite(v) ? v : fallback;
const optional = (
  v: unknown,
  { min, max }: { min: number; max: number },
): number | undefined =>
  typeof v === "number" && v > 0 ? clamp(v, min, max) : undefined;
const defined = <T extends object>(o: T): T =>
  Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;

export function readChoice(v: unknown): SpeakerChoice | null {
  const raw = record(v);
  if (typeof raw.id === "string")
    return speakerById(raw.id) ? { id: raw.id } : null;
  const own = record(raw.own);
  if (!SPEAKER_TYPES.includes(own.type as SpeakerType)) return null;
  return {
    own: defined({
      name:
        typeof own.name === "string"
          ? own.name.trim().slice(0, NAME_LENGTH)
          : "",
      type: own.type as SpeakerType,
      width: optional(own.width, OWN_LIMITS),
      depth: optional(own.depth, OWN_LIMITS),
      height: optional(own.height, OWN_LIMITS),
      lowestHz: optional(own.lowestHz, HZ_LIMITS),
    }),
  };
}

const spot = (v: unknown): Spot => {
  const raw = record(v);
  return { x: number(raw.x), y: number(raw.y), toe: number(raw.toe) };
};

/** A stored placement; null when it names no speaker the catalogue has. */
export function readPlacement(v: unknown): Placement | null {
  const raw = record(v);
  const speaker = readChoice(raw.speaker);
  if (!speaker) return null;
  const asPair = raw.asPair === true;
  const s = resolveSpeaker(speaker, asPair) as Speaker;
  const layout = record(raw.layout);
  const size = record(layout.room);
  const { min, max } = ROOM_LIMITS;
  const fresh = startLayout(s);
  const room = defined({
    width: clamp(number(size.width, fresh.room.width), min, max),
    length: clamp(number(size.length, fresh.room.length), min, max),
    height: optional(size.height, CEILING_LIMITS),
  });
  const speakers = list(layout.speakers);
  const seat = record(layout.seat);
  const started = startLayout(s, room);
  const surfaces = record(raw.surfaces);
  const surface = <K extends keyof Surfaces>(k: K): Surfaces[K] =>
    SURFACE_KINDS[k].find((v) => v === surfaces[k]) ?? "unknown";
  return tidy(
    defined({
      speaker,
      asPair,
      mirrored: raw.mirrored !== false,
      done: list(raw.done).filter((n) => Number.isInteger(n)) as number[],
      layout: defined({
        room,
        speakers:
          speakers.length === (s.pair ? 2 : 1)
            ? speakers.map(spot)
            : started.speakers,
        seat: {
          x: number(seat.x, started.seat.x),
          y: number(seat.y, started.seat.y),
        },
        height: s.pair
          ? undefined
          : clamp(
              number(layout.height, started.height),
              HEIGHT_LIMITS.min,
              HEIGHT_LIMITS.max,
            ),
      }),
      mainPlace: typeof raw.mainPlace === "string" ? raw.mainPlace : undefined,
      furniture: list(raw.furniture)
        .map(record)
        .filter((f) => FURNITURE_KINDS.includes(f.kind as FurnitureKind))
        .slice(0, MAX_THINGS)
        .map((f): Furniture => ({
          id: String(f.id),
          kind: f.kind as FurnitureKind,
          x: number(f.x),
          y: number(f.y),
          width: number(f.width, 1),
          depth: number(f.depth, 1),
          rotation: number(f.rotation),
          ...(f.side === "right" ? { side: "right" as const } : {}),
        })),
      openings: list(raw.openings)
        .map(record)
        .filter(
          (o) =>
            OPENING_KINDS.includes(o.kind as Opening["kind"]) &&
            ["top", "right", "bottom", "left"].includes(String(o.wall)),
        )
        .slice(0, MAX_THINGS)
        .map((o) => ({
          id: String(o.id),
          kind: o.kind as Opening["kind"],
          wall: o.wall as Opening["wall"],
          offset: number(o.offset),
          width: number(o.width, 1),
        })),
      surfaces: {
        floor: surface("floor"),
        walls: surface("walls"),
        ceiling: surface("ceiling"),
      },
      everywhere: raw.everywhere === true,
      micCount: optional(raw.micCount, { min: 1, max: MAX_MICS }),
      mics: Object.fromEntries(
        Object.entries(record(raw.mics)).flatMap(([i, p]) => {
          const at = record(p);
          return Number(i) < MAX_MICS
            ? [
                [
                  i,
                  {
                    x: cm(clamp(number(at.x), 0, room.width / 100)),
                    y: cm(clamp(number(at.y), 0, room.length / 100)),
                  },
                ],
              ]
            : [];
        }),
      ),
    }),
  );
}

/** The best placement for a room. When the seat may move, its furniture goes with it. */
export function atItsBest(
  p: Placement,
  moveSeat: boolean,
): { placement: Placement; compromises: Measure[] } {
  const s = resolveSpeaker(p.speaker, p.asPair)!;
  const { layout } = bestPlacement(p.layout, s, moveSeat);
  const by = {
    x: (layout.seat.x - p.layout.seat.x) / 100,
    y: (layout.seat.y - p.layout.seat.y) / 100,
  };
  const sofa = p.mainPlace?.split(":")[0];
  const moved = tidy({
    ...p,
    layout,
    furniture: p.furniture.map((f) =>
      f.id === sofa ? { ...f, x: f.x + by.x, y: f.y + by.y } : f,
    ),
  });
  // a sofa may not fit where the seat alone would: then the speakers follow the sofa
  if (distance(moved.layout.seat, layout.seat) > 1) {
    const again = bestPlacement(moved.layout, s, false);
    return {
      placement: tidy({ ...moved, layout: again.layout }),
      compromises: again.compromises,
    };
  }
  return {
    placement: moved,
    compromises: measure(moved.layout, s).filter(
      (m) => m.status === "near" || m.status === "off",
    ),
  };
}
