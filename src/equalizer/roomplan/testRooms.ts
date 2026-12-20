// Random but repeatable rooms for the tests. Claude AI, 2026-12-20.
import { insideRoom } from "./geometry";
import {
  FURNITURE_SIZE,
  type Corner,
  type Furniture,
  type FurnitureKind,
  type ListeningUse,
  type Point,
  type RoomPlan,
  type WallId,
} from "./types";

/** 0 to 1, the same row for the same seed (mulberry32). */
export function random(seed: number): () => number {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function randomPlan(seed: number): RoomPlan {
  const next = random(seed * 7919 + 13);
  const between = (lo: number, hi: number) => lo + (hi - lo) * next();
  const pick = <T>(list: readonly T[]) =>
    list[Math.floor(next() * list.length)];
  const width = between(2.2, 10);
  const depth = between(2.2, 10);
  const room: RoomPlan["room"] = {
    width,
    depth,
    height: between(2.1, 3.6),
    openings: Array.from({ length: Math.floor(next() * 4) }, (_, i) => ({
      id: `o${i}`,
      kind: pick(["window", "door", "open"] as const),
      wall: pick<WallId>(["top", "right", "bottom", "left"]),
      offset: between(0, Math.min(width, depth) / 2),
      width: between(0.6, Math.min(width, depth) / 2),
    })),
    surfaces: {
      floor: pick(["unknown", "wood", "tiles", "concrete", "carpet"] as const),
      walls: pick(["unknown", "plaster", "brick", "wood", "panels"] as const),
      ceiling: pick([
        "unknown",
        "plaster",
        "concrete",
        "wood",
        "panels",
      ] as const),
    },
  };
  if (next() < 0.4)
    room.cutOut = {
      corner: pick<Corner>([
        "topLeft",
        "topRight",
        "bottomRight",
        "bottomLeft",
      ]),
      width: between(0.5, width * 0.6),
      depth: between(0.5, depth * 0.6),
    };
  const inside = (): Point => {
    for (;;) {
      const p = { x: between(0.1, width - 0.1), y: between(0.1, depth - 0.1) };
      if (insideRoom(room, p)) return p;
    }
  };
  const kinds = Object.keys(FURNITURE_SIZE) as FurnitureKind[];
  const furniture: Furniture[] = Array.from(
    { length: Math.floor(next() * 7) },
    (_, i) => {
      const kind = pick(kinds);
      const { width: w, depth: d } = FURNITURE_SIZE[kind];
      return {
        id: `f${i}`,
        kind,
        ...inside(),
        width: w * between(0.7, 1.2),
        depth: d * between(0.7, 1.2),
        rotation: pick([0, 90, 180, 270, between(0, 360)]),
        side: pick(["left", "right"] as const),
      };
    },
  );
  return {
    room,
    furniture,
    speakers: Array.from({ length: Math.floor(next() * 4) }, (_, i) => ({
      id: `s${i}`,
      ...inside(),
      rotation: between(0, 360),
      role: next() < 0.2 ? ("sub" as const) : undefined,
    })),
    seats: Array.from({ length: Math.floor(next() * 6) }, (_, i) => ({
      id: `p${i}`,
      ...inside(),
      priority: i + 1,
    })),
    use: pick<ListeningUse>(["chair", "sofa", "several", "everywhere"]),
  };
}
