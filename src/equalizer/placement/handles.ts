// What can be taken hold of in the drawing, and what moving it does. Positions are metres
// from the room's top-left corner. Claude AI, 2026-12-20.
import type { Furniture, Point } from "../roomplan/types";
import {
  allPlaces,
  cm,
  keepFurniture,
  openingAt,
  openingCentre,
} from "./furniture";
import { clamp, distance, heading, mirrored, TOE_LIMITS } from "./layout";
import { roomSpace, type Placement } from "./placementData";
import type { Speaker } from "./resolve";

export type HandleKind =
  "speaker" | "turn" | "seat" | "furniture" | "opening" | "mic";
export interface Handle extends Point {
  id: string;
  kind: HandleKind;
  /** speaker or measuring point number */
  index: number;
  /** metres; at least a thumb's width on the screen */
  width: number;
  depth: number;
  rotation: number;
  thing?: Furniture;
}

/** dropped this close to a place in the furniture, the seat is that place */
const TAKE_PLACE_M = 0.28;

export function speakerHandles(
  p: Placement,
  s: Speaker,
  turnAt: number,
): Handle[] {
  return p.layout.speakers.flatMap((spot, index) => {
    const at = { x: spot.x / 100, y: spot.y / 100 };
    const r = (heading(p.layout, index) * Math.PI) / 180;
    const body: Handle = {
      id: `speaker-${index}`,
      kind: "speaker",
      index,
      ...at,
      width: s.width / 100,
      depth: s.depth / 100,
      rotation: 0,
    };
    return s.turns && s.pair
      ? [
          body,
          {
            ...body,
            id: `turn-${index}`,
            kind: "turn" as const,
            x: at.x + Math.sin(r) * turnAt,
            y: at.y + Math.cos(r) * turnAt,
            width: 0,
            depth: 0,
          },
        ]
      : [body];
  });
}

export const seatHandle = (p: Placement): Handle => ({
  id: "seat",
  kind: "seat",
  index: 0,
  x: p.layout.seat.x / 100,
  y: p.layout.seat.y / 100,
  width: 0,
  depth: 0,
  rotation: 0,
});

export function thingHandles(p: Placement): Handle[] {
  const room = roomSpace(p);
  const layer = (f: Furniture) => (f.kind === "rug" ? 0 : 1);
  const things = [...p.furniture].sort((a, b) => layer(a) - layer(b));
  return [
    ...things.map((f, index): Handle => ({
      id: f.id,
      kind: "furniture",
      index,
      x: f.x,
      y: f.y,
      width: f.width,
      depth: f.depth,
      rotation: f.rotation,
      thing: f,
    })),
    ...p.openings.map((o, index): Handle => ({
      id: o.id,
      kind: "opening",
      index,
      ...openingCentre(o, room),
      width: o.width,
      depth: 0,
      rotation: o.wall === "left" || o.wall === "right" ? 90 : 0,
    })),
  ];
}

export const micHandles = (points: Point[]): Handle[] =>
  points.map((at, index) => ({
    id: `mic-${index}`,
    kind: "mic",
    index,
    x: at.x,
    y: at.y,
    width: 0,
    depth: 0,
    rotation: 0,
  }));

function withSpot(
  p: Placement,
  index: number,
  change: Partial<Placement["layout"]["speakers"][number]>,
): Placement {
  const layout = {
    ...p.layout,
    speakers: p.layout.speakers.map((s, i) =>
      i === index ? { ...s, ...change } : s,
    ),
  };
  return { ...p, layout: p.mirrored ? mirrored(layout, index) : layout };
}

/** A speaker somewhere else, in centimetres; its twin follows when they are mirrored. */
export const moveSpeaker = withSpot;

/** The placement after a handle was moved to a point. `snap`: by hand, so near is there. */
export function moveHandle(
  p: Placement,
  h: Handle,
  to: Point,
  snap = false,
): Placement {
  const at = { x: Math.round(to.x * 100), y: Math.round(to.y * 100) };
  const room = roomSpace(p);
  switch (h.kind) {
    case "speaker":
      return withSpot(p, h.index, at);
    case "turn": {
      const s = p.layout.speakers[h.index];
      const deg = (Math.atan2(at.x - s.x, at.y - s.y) * 180) / Math.PI;
      const toe = Math.round(h.index === 0 ? deg : -deg);
      return withSpot(p, h.index, {
        toe: clamp(toe, TOE_LIMITS.min, TOE_LIMITS.max),
      });
    }
    case "seat": {
      const place = allPlaces(p.furniture)
        .map((x) => ({ x, away: distance(x, to) }))
        .filter((x) => x.away < TAKE_PLACE_M)
        .sort((a, b) => a.away - b.away)[0]?.x;
      return {
        ...p,
        layout: { ...p.layout, seat: at },
        mainPlace: snap ? place?.id : undefined,
      };
    }
    case "furniture":
      return {
        ...p,
        furniture: p.furniture.map((f) =>
          f.id === h.id ? keepFurniture({ ...f, ...to }, room, snap) : f,
        ),
      };
    case "opening":
      return {
        ...p,
        openings: p.openings.map((o) =>
          o.id === h.id ? openingAt(o, to, room) : o,
        ),
      };
    case "mic":
      return {
        ...p,
        mics: {
          ...p.mics,
          [h.index]: {
            x: cm(clamp(to.x, 0, room.width)),
            y: cm(clamp(to.y, 0, room.depth)),
          },
        },
      };
  }
}

/** By the keyboard: so many centimetres, or degrees for a speaker that is turned. */
export function nudgeHandle(
  p: Placement,
  h: Handle,
  dx: number,
  dy: number,
): Placement {
  if (h.kind === "turn") {
    const inward = h.index === 0 ? 1 : -1;
    const toe = p.layout.speakers[h.index].toe + (dx || dy) * inward;
    return withSpot(p, h.index, {
      toe: clamp(toe, TOE_LIMITS.min, TOE_LIMITS.max),
    });
  }
  return moveHandle(p, h, { x: h.x + dx / 100, y: h.y + dy / 100 });
}
