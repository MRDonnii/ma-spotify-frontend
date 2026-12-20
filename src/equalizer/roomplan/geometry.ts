// Plane geometry of a drawn room: its walls, what is inside it, where furniture stands and
// what a line crosses. Everything in metres, as types.ts describes. Claude AI, 2026-12-20.
import {
  CORNER_SOFA_SEAT,
  FURNITURE_SIZE,
  type Furniture,
  type FurnitureKind,
  type Opening,
  type Point,
  type Room,
  type WallId,
} from "./types";

export const distance = (a: Point, b: Point) =>
  Math.hypot(a.x - b.x, a.y - b.y);
export const clamp = (v: number, lo: number, hi: number) =>
  Math.min(Math.max(v, lo), Math.max(lo, hi));

export interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
const inRect = (r: Rect, p: Point, margin = 0) =>
  p.x > r.x0 - margin &&
  p.x < r.x1 + margin &&
  p.y > r.y0 - margin &&
  p.y < r.y1 + margin;

/** The part of a→b inside a rectangle, as fractions of the way, or null. */
export function crossing(r: Rect, a: Point, b: Point): [number, number] | null {
  let from = 0;
  let to = 1;
  for (const [p, d, lo, hi] of [
    [a.x, b.x - a.x, r.x0, r.x1],
    [a.y, b.y - a.y, r.y0, r.y1],
  ]) {
    if (Math.abs(d) < 1e-9) {
      if (p <= lo || p >= hi) return null;
      continue;
    }
    const [t0, t1] = [(lo - p) / d, (hi - p) / d];
    from = Math.max(from, Math.min(t0, t1));
    to = Math.min(to, Math.max(t0, t1));
  }
  return to - from > 1e-6 ? [from, to] : null;
}

// ---------- the room ----------
export function cutRect(room: Room): Rect | null {
  const c = room.cutOut;
  if (!c || c.width <= 0 || c.depth <= 0) return null;
  const w = Math.min(c.width, room.width);
  const d = Math.min(c.depth, room.depth);
  const left = c.corner === "topLeft" || c.corner === "bottomLeft";
  const top = c.corner === "topLeft" || c.corner === "topRight";
  return {
    x0: left ? 0 : room.width - w,
    x1: left ? w : room.width,
    y0: top ? 0 : room.depth - d,
    y1: top ? d : room.depth,
  };
}

export function insideRoom(room: Room, p: Point): boolean {
  if (p.x <= 0 || p.y <= 0 || p.x >= room.width || p.y >= room.depth)
    return false;
  const cut = cutRect(room);
  return !cut || p.x < cut.x0 || p.x > cut.x1 || p.y < cut.y0 || p.y > cut.y1;
}

/** Whether a straight line between two points in the room stays in it. */
export function sameRoomLine(room: Room, a: Point, b: Point): boolean {
  const cut = cutRect(room);
  return !cut || !crossing(cut, a, b);
}

export const floorArea = (room: Room) => {
  const cut = cutRect(room);
  return (
    room.width * room.depth - (cut ? (cut.x1 - cut.x0) * (cut.y1 - cut.y0) : 0)
  );
};
export const roomVolume = (room: Room) => floorArea(room) * room.height;

export interface Wall {
  id: WallId;
  /** the smaller coordinate first */
  from: Point;
  to: Point;
  /** into the room */
  normal: Point;
}

export function roomWalls(room: Room): Wall[] {
  const { width: W, depth: D } = room;
  const cut = cutRect(room);
  const corner = cut ? room.cutOut!.corner : null;
  const w = cut ? cut.x1 - cut.x0 : 0;
  const d = cut ? cut.y1 - cut.y0 : 0;
  const is = (c: string) => (corner === c ? 1 : 0);
  const p = (x: number, y: number) => ({ x, y });
  const walls: Wall[] = [
    {
      id: "top",
      from: p(w * is("topLeft"), 0),
      to: p(W - w * is("topRight"), 0),
      normal: p(0, 1),
    },
    {
      id: "right",
      from: p(W, d * is("topRight")),
      to: p(W, D - d * is("bottomRight")),
      normal: p(-1, 0),
    },
    {
      id: "bottom",
      from: p(w * is("bottomLeft"), D),
      to: p(W - w * is("bottomRight"), D),
      normal: p(0, -1),
    },
    {
      id: "left",
      from: p(0, d * is("topLeft")),
      to: p(0, D - d * is("bottomLeft")),
      normal: p(1, 0),
    },
  ];
  if (cut) {
    const top = cut.y0 === 0 && corner!.startsWith("top");
    const left = corner!.endsWith("Left");
    const y = top ? cut.y1 : cut.y0;
    const x = left ? cut.x1 : cut.x0;
    walls.push(
      {
        id: "cutHorizontal",
        from: p(cut.x0, y),
        to: p(cut.x1, y),
        normal: p(0, top ? 1 : -1),
      },
      {
        id: "cutVertical",
        from: p(x, cut.y0),
        to: p(x, cut.y1),
        normal: p(left ? 1 : -1, 0),
      },
    );
  }
  return walls.filter((wall) => distance(wall.from, wall.to) > 1e-6);
}

/** Where a point on a wall is along it, in the coordinate an opening's offset uses. */
export const alongWall = (wall: Wall, p: Point) =>
  wall.normal.x === 0 ? p.x : p.y;

/** The opening at a point of a wall, if any. */
export const openingAt = (
  room: Room,
  wall: Wall,
  p: Point,
): Opening | undefined => {
  const at = alongWall(wall, p);
  return room.openings.find(
    (o) => o.wall === wall.id && at >= o.offset && at <= o.offset + o.width,
  );
};

/** The walls without the parts that are open to another room. */
export function solidWalls(room: Room): Wall[] {
  return roomWalls(room).flatMap((wall) => {
    const at = (v: number): Point =>
      wall.normal.x === 0 ? { x: v, y: wall.from.y } : { x: wall.from.x, y: v };
    const end = alongWall(wall, wall.to);
    const parts: Wall[] = [];
    let from = alongWall(wall, wall.from);
    const open = room.openings
      .filter((o) => o.kind === "open" && o.wall === wall.id)
      .sort((a, b) => a.offset - b.offset);
    for (const o of open) {
      if (o.offset > from)
        parts.push({
          ...wall,
          from: at(from),
          to: at(Math.min(o.offset, end)),
        });
      from = Math.max(from, o.offset + o.width);
    }
    if (from < end) parts.push({ ...wall, from: at(from), to: at(end) });
    return parts;
  });
}

/** How far a point is from a wall (its nearest part). */
export const toWall = (wall: Wall, p: Point) =>
  distance(p, {
    x: clamp(p.x, wall.from.x, wall.to.x),
    y: clamp(p.y, wall.from.y, wall.to.y),
  });
/** How far a point is straight out from a wall, or null where it is not in front of it. At the
 *  corner that a cut-out leaves sticking into the room, a point can be near both walls and in
 *  front of neither. */
export function inFrontOf(wall: Wall, p: Point): number | null {
  const out =
    (p.x - wall.from.x) * wall.normal.x + (p.y - wall.from.y) * wall.normal.y;
  const at = alongWall(wall, p);
  return out >= 0 &&
    at >= alongWall(wall, wall.from) &&
    at <= alongWall(wall, wall.to)
    ? out
    : null;
}
/** The nearest wall; an open side does not count. */
export const wallDistance = (
  room: Room,
  p: Point,
  /** solidWalls(room), when many places are looked at */
  walls: Wall[] = solidWalls(room),
) => walls.reduce((least, w) => Math.min(least, toWall(w, p)), Infinity);

// ---------- furniture ----------
/** A direction turned clockwise on the drawing. */
export function turned(v: Point, degrees: number): Point {
  const a = (degrees * Math.PI) / 180;
  const [c, s] = [Math.cos(a), Math.sin(a)];
  return { x: v.x * c - v.y * s, y: v.x * s + v.y * c };
}
/** Where a speaker plays, or a sofa looks. */
export const frontOf = (rotation: number) => turned({ x: 0, y: 1 }, rotation);

type Placed = Pick<Furniture, "x" | "y" | "rotation">;
export const toLocal = (f: Placed, p: Point) =>
  turned({ x: p.x - f.x, y: p.y - f.y }, -f.rotation);
export function toRoom(f: Placed, p: Point): Point {
  const v = turned(p, f.rotation);
  return { x: f.x + v.x, y: f.y + v.y };
}

export const heightOf = (f: Furniture) =>
  f.height ?? FURNITURE_SIZE[f.kind].height;

/** How far the chairs stand out from a dining table, at its front and back. */
export const CHAIR_DEPTH = 0.5;

/** What stands on the floor, in the furniture's own coordinates. A dining table is its table
 *  top: people sit on the rest. */
export function footprint(f: Furniture): Rect[] {
  const [w, d] = [f.width / 2, f.depth / 2];
  if (f.kind === "cornerSofa") {
    const seat = Math.min(CORNER_SOFA_SEAT, f.depth, f.width);
    return [
      { x0: -w, x1: w, y0: -d, y1: -d + seat },
      f.side === "right"
        ? { x0: w - seat, x1: w, y0: -d, y1: d }
        : { x0: -w, x1: -w + seat, y0: -d, y1: d },
    ];
  }
  if (f.kind === "diningTable") {
    const top = Math.max(d - CHAIR_DEPTH, Math.min(d, 0.3));
    return [{ x0: -w, x1: w, y0: -top, y1: top }];
  }
  return [{ x0: -w, x1: w, y0: -d, y1: d }];
}

export const onFurniture = (f: Furniture, p: Point, margin = 0) => {
  const local = toLocal(f, p);
  return footprint(f).some((r) => inRect(r, local, margin));
};

/** The part of a→b over a piece of furniture. */
export function crossesFurniture(
  f: Furniture,
  a: Point,
  b: Point,
): [number, number] | null {
  const [la, lb] = [toLocal(f, a), toLocal(f, b)];
  const hits = footprint(f)
    .map((r) => crossing(r, la, lb))
    .filter((h) => h !== null);
  if (!hits.length) return null;
  return [
    Math.min(...hits.map((h) => h[0])),
    Math.max(...hits.map((h) => h[1])),
  ];
}

/** Nobody holds a phone inside these. */
const SOLID: readonly FurnitureKind[] = [
  "diningTable",
  "lowTable",
  "bookcase",
  "tvUnit",
  "curtains",
];
const SOLID_MARGIN = 0.05;

/** Whether a microphone, or a head, can be at a place. */
export const isFree = (room: Room, furniture: Furniture[], p: Point) =>
  insideRoom(room, p) &&
  !furniture.some(
    (f) => SOLID.includes(f.kind) && onFurniture(f, p, SOLID_MARGIN),
  );

/** The free place nearest to a point, or null in a room without any. */
export function nearestFree(
  room: Room,
  furniture: Furniture[],
  p: Point,
): Point | null {
  if (isFree(room, furniture, p)) return { x: p.x, y: p.y };
  const start = {
    x: clamp(p.x, 0, room.width),
    y: clamp(p.y, 0, room.depth),
  };
  const far = Math.hypot(room.width, room.depth);
  for (let r = 0.05; r <= far; r += 0.05) {
    const steps = Math.max(8, Math.round((2 * Math.PI * r) / 0.1));
    for (let i = 0; i < steps; i++) {
      const a = (2 * Math.PI * i) / steps;
      const q = { x: start.x + r * Math.cos(a), y: start.y + r * Math.sin(a) };
      if (isFree(room, furniture, q)) return q;
    }
  }
  return null;
}
