// Furniture, windows and doors in the drawn room: where they can stand, the places to sit in
// them, and a few rooms to start from. Metres, as in roomplan/types.ts. Claude AI, 2026-12-20.
import {
  BED_EAR_HEIGHT,
  CORNER_SOFA_SEAT,
  EAR_HEIGHT,
  FURNITURE_SIZE,
  type Furniture,
  type FurnitureKind,
  type Opening,
  type Point,
  type Surfaces,
} from "../roomplan/types";

export interface Space {
  width: number;
  depth: number;
}
/** the outer walls; the drawing has no L-shaped rooms yet */
export type OuterWall = "top" | "right" | "bottom" | "left";

/** In the order they are offered; the first ones lie under the others in the drawing. */
export const FURNITURE_KINDS: FurnitureKind[] = [
  "sofa",
  "cornerSofa",
  "armchair",
  "bed",
  "diningTable",
  "lowTable",
  "bookcase",
  "tvUnit",
  "rug",
  "curtains",
];
export const OPENING_KINDS: Opening["kind"][] = ["window", "door", "open"];
const OPENING_WIDTH: Record<Opening["kind"], number> = {
  window: 1.4,
  door: 0.9,
  open: 2,
};
export const MAX_THINGS = 40;
export const SIZE_LIMITS = { min: 0.1, max: 6 };
export const TURN_STEP = 15;
/** let go this close to a wall, it stands against it */
const SNAP_M = 0.12;
const SEAT_WIDTH = 0.6;
const ARMREST = 0.3;
const MAX_IN_A_ROW = 5;
const CHAIR_INSET = 0.25;
const HEAD_FROM_BACK = 0.35;
const TWO_PILLOWS = 1.2;

const clamp = (v: number, min: number, max: number) =>
  Math.min(Math.max(v, min), Math.max(min, max));
export const cm = (v: number) => Math.round(v * 100) / 100;
let counter = 0;
export const newId = () =>
  `${Date.now().toString(36)}${(counter++ % 1296).toString(36)}`;

/** A point given from a thing's own centre (x to its right on the drawing, y to its front). */
export function fromCentre(
  f: Pick<Furniture, "x" | "y" | "rotation">,
  p: Point,
): Point {
  const r = (f.rotation * Math.PI) / 180;
  return {
    x: f.x + p.x * Math.cos(r) - p.y * Math.sin(r),
    y: f.y + p.x * Math.sin(r) + p.y * Math.cos(r),
  };
}

/** Half the room a turned thing takes, along x and y. */
function halfExtent(f: Furniture): Space {
  const r = (f.rotation * Math.PI) / 180;
  const [c, s] = [Math.abs(Math.cos(r)), Math.abs(Math.sin(r))];
  return {
    width: (f.width * c + f.depth * s) / 2,
    depth: (f.width * s + f.depth * c) / 2,
  };
}

/** Where a thing ends, to the right and down. */
export function edgesOf(f: Furniture): { right: number; bottom: number } {
  const half = halfExtent(f);
  return { right: f.x + half.width, bottom: f.y + half.depth };
}

const WALL_ROTATION: Record<OuterWall, number> = {
  top: 0,
  right: 90,
  bottom: 180,
  left: 270,
};
export function nearestWall(p: Point, room: Space): OuterWall {
  const away: [OuterWall, number][] = [
    ["top", p.y],
    ["right", room.width - p.x],
    ["bottom", room.depth - p.y],
    ["left", p.x],
  ];
  return away.sort((a, b) => a[1] - b[1])[0][0];
}
export const wallLength = (wall: string, room: Space) =>
  wall === "top" || wall === "bottom" ? room.width : room.depth;

/** The thing inside the room. Curtains always hang on the nearest wall; with `snap` anything
 *  let go near a wall is put against it. */
export function keepFurniture(
  f: Furniture,
  room: Space,
  snap = false,
): Furniture {
  const size = {
    ...f,
    width: cm(clamp(f.width, SIZE_LIMITS.min, SIZE_LIMITS.max)),
    depth: cm(clamp(f.depth, SIZE_LIMITS.min, SIZE_LIMITS.max)),
    rotation: ((Math.round(f.rotation) % 360) + 360) % 360,
  };
  if (f.kind === "curtains") {
    const wall = nearestWall(f, room);
    size.rotation = WALL_ROTATION[wall];
    size.width = cm(Math.min(size.width, wallLength(wall, room)));
  }
  const half = halfExtent(size);
  const place = (v: number, h: number, length: number) => {
    const inside = h * 2 >= length ? length / 2 : clamp(v, h, length - h);
    if (!snap && f.kind !== "curtains") return inside;
    if (inside - h < SNAP_M) return Math.min(h, length / 2);
    if (length - h - inside < SNAP_M) return Math.max(length - h, length / 2);
    return inside;
  };
  let x = place(f.x, half.width, room.width);
  let y = place(f.y, half.depth, room.depth);
  if (f.kind === "curtains") {
    const wall = nearestWall(f, room);
    if (wall === "top") y = half.depth;
    if (wall === "bottom") y = room.depth - half.depth;
    if (wall === "left") x = half.width;
    if (wall === "right") x = room.width - half.width;
  }
  return { ...size, x: cm(x), y: cm(y) };
}

/** A new one, in the middle of the room; seats face the speakers. */
export function newFurniture(kind: FurnitureKind, room: Space): Furniture {
  const { width, depth } = FURNITURE_SIZE[kind];
  const faces: FurnitureKind[] = ["sofa", "cornerSofa", "armchair", "bed"];
  return keepFurniture(
    {
      id: newId(),
      kind,
      x: room.width / 2,
      y: kind === "curtains" ? room.depth : room.depth / 2,
      width,
      depth,
      rotation: faces.includes(kind) ? 180 : 0,
    },
    room,
  );
}

const COPY_OFFSET = 0.3;
export const copyOf = (f: Furniture, room: Space): Furniture =>
  keepFurniture(
    { ...f, id: newId(), x: f.x + COPY_OFFSET, y: f.y + COPY_OFFSET },
    room,
  );

// ---------- windows, doors and open sides ----------
export function keepOpening(o: Opening, room: Space): Opening {
  const length = wallLength(o.wall, room);
  const width = cm(clamp(o.width, 0.3, length));
  return { ...o, width, offset: cm(clamp(o.offset, 0, length - width)) };
}
export function openingCentre(o: Opening, room: Space): Point {
  const along = o.offset + o.width / 2;
  if (o.wall === "top") return { x: along, y: 0 };
  if (o.wall === "bottom") return { x: along, y: room.depth };
  return { x: o.wall === "left" ? 0 : room.width, y: along };
}
/** Moved to the wall nearest a point. */
export function openingAt(o: Opening, p: Point, room: Space): Opening {
  const wall = nearestWall(p, room);
  const along = wall === "top" || wall === "bottom" ? p.x : p.y;
  return keepOpening({ ...o, wall, offset: along - o.width / 2 }, room);
}
export const newOpening = (kind: Opening["kind"], room: Space): Opening =>
  keepOpening(
    {
      id: newId(),
      kind,
      wall: "right",
      offset: room.depth / 2 - OPENING_WIDTH[kind] / 2,
      width: OPENING_WIDTH[kind],
    },
    room,
  );

// ---------- places to sit ----------
export interface Place extends Point {
  /** `<furniture id>:<number>` */
  id: string;
  furnitureId: string;
  kind: FurnitureKind;
  /** counted from the left of whoever sits there */
  index: number;
  count: number;
  earHeight: number;
}

/** The places in one piece of furniture, from the left of whoever sits there. */
export function placesIn(f: Furniture): Place[] {
  const inARow = (width: number, centre: number, y: number): Point[] => {
    const n = clamp(
      Math.round((width - ARMREST) / SEAT_WIDTH),
      1,
      MAX_IN_A_ROW,
    );
    const each = (width - ARMREST) / n;
    // whoever sits facing down the drawing has the left hand at its right
    return Array.from({ length: n }, (_, i) => ({
      x: centre + (width - ARMREST) / 2 - each * (i + 0.5),
      y,
    }));
  };
  let points: Point[];
  let earHeight = EAR_HEIGHT;
  switch (f.kind) {
    case "sofa":
      points = inARow(f.width, 0, HEAD_FROM_BACK - f.depth / 2);
      break;
    case "cornerSofa": {
      const right = f.side === "right" ? 1 : -1;
      const back = Math.max(f.width - CORNER_SOFA_SEAT, SEAT_WIDTH);
      points = inARow(
        back,
        (-right * CORNER_SOFA_SEAT) / 2,
        HEAD_FROM_BACK - f.depth / 2,
      );
      const end = {
        x: (right * (f.width - CORNER_SOFA_SEAT)) / 2,
        y: f.depth / 2 - HEAD_FROM_BACK,
      };
      points = right > 0 ? [end, ...points] : [...points, end];
      break;
    }
    case "armchair":
      points = [{ x: 0, y: HEAD_FROM_BACK - f.depth / 2 }];
      break;
    case "bed": {
      const y = HEAD_FROM_BACK - f.depth / 2;
      points =
        f.width >= TWO_PILLOWS
          ? [
              { x: f.width / 4, y },
              { x: -f.width / 4, y },
            ]
          : [{ x: 0, y }];
      earHeight = BED_EAR_HEIGHT;
      break;
    }
    case "diningTable": {
      const n = Math.max(1, Math.floor(f.width / SEAT_WIDTH));
      const y = f.depth / 2 - CHAIR_INSET;
      const side = (at: number) =>
        Array.from({ length: n }, (_, i) => ({
          x: ((i + 0.5) / n - 0.5) * f.width,
          y: at,
        }));
      points = [...side(-y), ...side(y)];
      break;
    }
    default:
      points = [];
  }
  return points.map((p, index) => {
    const at = fromCentre(f, p);
    return {
      id: `${f.id}:${index}`,
      furnitureId: f.id,
      kind: f.kind,
      index,
      count: points.length,
      x: cm(at.x),
      y: cm(at.y),
      earHeight,
    };
  });
}
export const allPlaces = (furniture: Furniture[]): Place[] =>
  furniture.flatMap(placesIn);

// ---------- rooms to start from ----------
export const ROOM_STARTS = [
  "living",
  "dining",
  "bedroom",
  "office",
  "bathroom",
] as const;
export type RoomStart = (typeof ROOM_STARTS)[number];

type Thing = [FurnitureKind, number, number, number, Partial<Furniture>?];
type Hole = [Opening["kind"], OuterWall, number, number];
interface Start {
  size: Space;
  things: Thing[];
  holes: Hole[];
  /** which furniture and place in it is the main one */
  main?: [number, number];
  surfaces?: Partial<Surfaces>;
}
const STARTS: Record<RoomStart, Start> = {
  living: {
    size: { width: 4.2, depth: 5 },
    things: [
      ["sofa", 2.1, 4.1, 180],
      ["rug", 2.1, 2.7, 0],
      ["lowTable", 2.1, 2.8, 0],
      ["tvUnit", 2.1, 0.2, 0],
      ["bookcase", 0.18, 4.2, 270],
    ],
    holes: [
      ["window", "right", 1.8, 1.6],
      ["door", "left", 2.4, 0.9],
    ],
    main: [0, 1],
    surfaces: { floor: "wood" },
  },
  dining: {
    size: { width: 3.8, depth: 4.5 },
    things: [
      ["diningTable", 1.9, 2.6, 90],
      ["bookcase", 3.2, 4.32, 180, { width: 1 }],
    ],
    holes: [
      ["window", "right", 1.5, 1.8],
      ["open", "left", 2.2, 1.6],
    ],
    main: [0, 0],
    surfaces: { floor: "wood" },
  },
  bedroom: {
    size: { width: 3.6, depth: 4 },
    things: [
      ["bed", 1.8, 2.97, 180],
      ["curtains", 3.5, 2, 90],
    ],
    holes: [
      ["window", "right", 1.2, 1.6],
      ["door", "left", 0.4, 0.8],
    ],
    main: [0, 0],
  },
  office: {
    size: { width: 3, depth: 3.5 },
    things: [
      ["diningTable", 1.5, 1.8, 0, { width: 1.1, depth: 1.7 }],
      ["bookcase", 1.2, 3.32, 180],
    ],
    holes: [
      ["window", "right", 1, 1.2],
      ["door", "left", 2.4, 0.8],
    ],
    main: [0, 1],
  },
  bathroom: {
    size: { width: 2, depth: 2.6 },
    things: [],
    holes: [
      ["window", "top", 0.2, 0.6],
      ["door", "bottom", 1, 0.8],
    ],
    surfaces: { floor: "tiles" },
  },
};

export interface StartedRoom {
  size: Space;
  furniture: Furniture[];
  openings: Opening[];
  surfaces: Partial<Surfaces>;
  /** the main place; none: all over the room */
  main: string | null;
}
export function startRoom(start: RoomStart): StartedRoom {
  const { size, things, holes, main, surfaces = {} } = STARTS[start];
  const furniture = things.map(([kind, x, y, rotation, more]) =>
    keepFurniture(
      {
        id: newId(),
        kind,
        x,
        y,
        width: FURNITURE_SIZE[kind].width,
        depth: FURNITURE_SIZE[kind].depth,
        rotation,
        ...more,
      },
      size,
    ),
  );
  return {
    size,
    furniture,
    openings: holes.map(([kind, wall, offset, width]) =>
      keepOpening({ id: newId(), kind, wall, offset, width }, size),
    ),
    surfaces,
    main: main ? `${furniture[main[0]].id}:${main[1]}` : null,
  };
}
