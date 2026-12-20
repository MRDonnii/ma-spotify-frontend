// Whether a room looks hard, mixed or soft, from what it is made of and what stands in it.
//
// The share of the surfaces that takes sound up is worked out with ordinary textbook figures
// for speech and midrange. It sorts rooms into three kinds and nothing more: the result is not
// shown as a number, and it never changes a correction. Claude AI, 2026-12-20.
import { floorArea, heightOf, roomWalls } from "./geometry";
import type {
  CeilingKind,
  FloorKind,
  Furniture,
  Opening,
  Room,
  Surfaces,
  WallKind,
} from "./types";

export type Hardness = "hard" | "mixed" | "soft";
export type SurfaceName = keyof Surfaces;

export interface SurfaceVerdict {
  /** null: too much is unknown to say */
  hardness: Hardness | null;
  /** it would be the same whatever the unknown surfaces turn out to be */
  sure: boolean;
  /** what was answered with "don't know" */
  unknown: SurfaceName[];
  /** a text under equalizer.roomplan.surfaces */
  textKey: string;
}

type Range = readonly [low: number, likely: number, high: number];
const known = (v: number): Range => [v, v, v];
const FLOOR: Record<FloorKind, Range> = {
  unknown: [0.02, 0.07, 0.3],
  wood: known(0.07),
  tiles: known(0.02),
  concrete: known(0.02),
  carpet: known(0.3),
};
const WALLS: Record<WallKind, Range> = {
  unknown: [0.03, 0.05, 0.08],
  plaster: known(0.05),
  brick: known(0.03),
  wood: known(0.08),
  panels: known(0.5),
};
const CEILING: Record<CeilingKind, Range> = {
  unknown: [0.02, 0.05, 0.08],
  plaster: known(0.05),
  concrete: known(0.02),
  wood: known(0.08),
  panels: known(0.6),
};
const OPENING: Record<Opening["kind"], number> = {
  window: 0.04,
  door: 0.07,
  // the next room sends some of it back
  open: 0.5,
};

/** m² of fully absorbing surface a piece of furniture is worth. */
function furnitureArea(f: Furniture): number {
  const floor = f.width * f.depth;
  switch (f.kind) {
    case "sofa":
    case "armchair":
      return floor * 0.9;
    case "cornerSofa":
      return floor * 0.65;
    case "bed":
      return floor * 0.8;
    case "rug":
      return floor * 0.3;
    case "curtains":
      return f.width * heightOf(f) * 0.5;
    case "bookcase":
      return f.width * heightOf(f) * 0.25;
    case "diningTable":
      return 0.5;
    default:
      return 0.1;
  }
}

const HARD_BELOW = 0.085;
const SOFT_FROM = 0.15;
const classify = (share: number): Hardness =>
  share < HARD_BELOW ? "hard" : share < SOFT_FROM ? "mixed" : "soft";

/** An ordinary living room, for when only the surfaces were chosen. */
const ORDINARY: Pick<Room, "width" | "depth" | "height" | "openings"> = {
  width: 5,
  depth: 4,
  height: 2.5,
  openings: [],
};

export function surfaceVerdict(input: {
  surfaces: Surfaces;
  /** left out when no room was drawn */
  room?: Room;
  furniture?: Furniture[];
}): SurfaceVerdict {
  const { surfaces, furniture = [] } = input;
  const room: Room = { ...ORDINARY, ...input.room, surfaces };
  const floor = floorArea(room);
  const round = roomWalls(room).reduce(
    (s, w) => s + Math.abs(w.to.x - w.from.x) + Math.abs(w.to.y - w.from.y),
    0,
  );
  const wall = round * room.height;
  let bare = wall;
  let fixed = furniture.reduce((s, f) => s + furnitureArea(f), 0);
  for (const o of room.openings) {
    const height =
      o.kind === "window" ? 1.3 : o.kind === "door" ? 2 : room.height;
    const area = Math.min(o.width * height, bare);
    bare -= area;
    fixed += area * OPENING[o.kind];
  }
  const share = (i: 0 | 1 | 2) =>
    (fixed +
      floor * FLOOR[surfaces.floor][i] +
      bare * WALLS[surfaces.walls][i] +
      floor * CEILING[surfaces.ceiling][i]) /
    (2 * floor + wall);
  const [low, likely, high] = [share(0), share(1), share(2)].map(classify);
  const unknown = (["floor", "walls", "ceiling"] as const).filter(
    (k) => surfaces[k] === "unknown",
  );
  // the floor alone can make the difference between hard and soft
  const nothingKnown = unknown.length === 3 && !furniture.length;
  const hardness =
    nothingKnown || (low === "hard" && high === "soft") ? null : likely;
  return {
    hardness,
    sure: hardness !== null && low === high,
    unknown,
    textKey: `equalizer.roomplan.surfaces.${hardness ?? "unknown"}`,
  };
}
