// What may help in a room as it was drawn, at most three things, the one that helps most
// first. Only what simple geometry can show is said, and nothing here touches a correction:
// after a change the room is measured again. Claude AI, 2026-12-20.
import {
  clamp,
  crossesFurniture,
  distance,
  heightOf,
  inFrontOf,
  insideRoom,
  onFurniture,
  sameRoomLine,
  solidWalls,
  type Wall,
} from "./geometry";
import { firstReflections } from "./reflections";
import { facing, resolveSeats } from "./seats";
import { surfaceVerdict } from "./surfaces";
import {
  EAR_HEIGHT,
  type Point,
  type RoomPlan,
  type RoomSpeaker,
  type Seat,
  type WallId,
} from "./types";

export type AdviceKind =
  | "speaker_blocked"
  | "speaker_in_bookcase"
  | "speaker_in_corner"
  | "seat_at_wall"
  | "rug"
  | "window_reflection"
  | "wall_reflection"
  | "soften";

export interface Advice {
  kind: AdviceKind;
  /** title and text are `${textKey}.title` and `${textKey}.text` */
  textKey: string;
  /** it works by making the room softer */
  dampens: boolean;
  /** where on the drawing, when it has a place */
  at?: Point;
  speakerId?: string;
  furnitureId?: string;
  seatId?: string;
  wall?: WallId;
}

export const MAX_ADVICE = 3;
/** Which helps most. A rug counts for more in a hard room. */
const EFFECT: Record<AdviceKind, number> = {
  speaker_blocked: 100,
  speaker_in_bookcase: 80,
  speaker_in_corner: 70,
  seat_at_wall: 60,
  rug: 50,
  soften: 45,
  window_reflection: 42,
  wall_reflection: 40,
};
const HARD_ROOM_RUG = 65;
const DAMPENS: readonly AdviceKind[] = [
  "rug",
  "soften",
  "window_reflection",
  "wall_reflection",
];

const CORNER_WITHIN = 0.4;
const BACK_WALL_WITHIN = 0.5;
const DEFAULT_SPEAKER_HEIGHT = 0.9;

/** How high a speaker's middle is: as given, or on what it stands. */
export function speakerHeight(plan: RoomPlan, s: RoomSpeaker): number {
  if (s.height !== undefined) return s.height;
  const under = plan.furniture.find(
    (f) => (f.kind === "tvUnit" || f.kind === "lowTable") && onFurniture(f, s),
  );
  return under ? heightOf(under) + 0.2 : DEFAULT_SPEAKER_HEIGHT;
}

/** The furniture a speaker plays into on its way to a seat. */
export function blockedBy(plan: RoomPlan, s: RoomSpeaker, seat: Seat) {
  const from = speakerHeight(plan, s);
  const to = seat.earHeight ?? EAR_HEIGHT;
  return plan.furniture.find((f) => {
    if (f.kind === "rug" || f.kind === "curtains") return false;
    if (f.id === seat.furnitureId || onFurniture(f, seat)) return false;
    if (onFurniture(f, s)) return false;
    const hit = crossesFurniture(f, s, seat);
    if (!hit) return false;
    const low = Math.min(...hit.map((t) => from + (to - from) * t));
    return heightOf(f) > low;
  });
}

const closeTo = (wall: Wall, p: Point, within: number) =>
  (inFrontOf(wall, p) ?? Infinity) < within;

const inCorner = (plan: RoomPlan, s: RoomSpeaker) => {
  const near = solidWalls(plan.room).filter((w) =>
    closeTo(w, s, CORNER_WITHIN),
  );
  return (
    near.some((w) => w.normal.x !== 0) && near.some((w) => w.normal.y !== 0)
  );
};

/** The wall close behind a seat, seen from where the sound comes. */
export function wallBehind(plan: RoomPlan, seat: Seat): WallId | null {
  const look = facing(plan, seat);
  const behind = solidWalls(plan.room).find(
    (w) =>
      w.normal.x * look.x + w.normal.y * look.y > 0.7 &&
      closeTo(w, seat, BACK_WALL_WITHIN),
  );
  return behind?.id ?? null;
}

/** Where the sound that goes by way of the floor meets it. */
export function floorReflection(
  plan: RoomPlan,
  s: RoomSpeaker,
  seat: Seat,
): Point {
  const up = speakerHeight(plan, s);
  const t = clamp(up / (up + (seat.earHeight ?? EAR_HEIGHT)), 0, 1);
  return { x: s.x + (seat.x - s.x) * t, y: s.y + (seat.y - s.y) * t };
}

/** A bare hard floor where the sound meets it on the way to the seat. */
function rugSpot(plan: RoomPlan, speakers: RoomSpeaker[], seat: Seat) {
  const { floor } = plan.room.surfaces;
  if (floor === "unknown" || floor === "carpet") return null;
  const bare = speakers
    .filter((s) => distance(s, seat) > 1 && sameRoomLine(plan.room, s, seat))
    .map((s) => floorReflection(plan, s, seat))
    .filter(
      (p) =>
        insideRoom(plan.room, p) &&
        !plan.furniture.some((f) => onFurniture(f, p)),
    );
  if (!bare.length) return null;
  return {
    x: bare.reduce((a, p) => a + p.x, 0) / bare.length,
    y: bare.reduce((a, p) => a + p.y, 0) / bare.length,
  };
}

/** Everything that fits the drawing, the most useful first. */
export function allAdvice(plan: RoomPlan): Advice[] {
  const found = new Map<AdviceKind, Advice>();
  const add = (kind: AdviceKind, where: Partial<Advice> = {}) => {
    if (!found.has(kind))
      found.set(kind, {
        ...where,
        kind,
        textKey: `equalizer.roomplan.advice.${kind}`,
        dampens: DAMPENS.includes(kind),
      });
  };
  const { seats, guessed } = resolveSeats(plan);
  const seat = guessed ? undefined : seats[0];
  const speakers = plan.speakers.filter(
    (s) => s.role !== "sub" && insideRoom(plan.room, s),
  );
  for (const s of speakers) {
    const speakerId = s.id;
    const at = { x: s.x, y: s.y };
    const shelf = plan.furniture.find(
      (f) =>
        f.kind === "bookcase" &&
        onFurniture(f, s) &&
        // on top of a low one is not in it
        speakerHeight(plan, s) < heightOf(f),
    );
    if (shelf)
      add("speaker_in_bookcase", { speakerId, at, furnitureId: shelf.id });
    else if (inCorner(plan, s)) add("speaker_in_corner", { speakerId, at });
    const blocks = seat && blockedBy(plan, s, seat);
    if (blocks)
      add("speaker_blocked", { speakerId, at, furnitureId: blocks.id });
  }
  const { hardness } = surfaceVerdict({
    surfaces: plan.room.surfaces,
    room: plan.room,
    furniture: plan.furniture,
  });
  if (seat) {
    const seatId = seat.id;
    const wall = wallBehind(plan, seat);
    if (wall)
      add("seat_at_wall", { seatId, wall, at: { x: seat.x, y: seat.y } });
    const rug = rugSpot(plan, speakers, seat);
    if (rug) add("rug", { at: rug });
    for (const r of firstReflections(plan, speakers, seat))
      add(r.window ? "window_reflection" : "wall_reflection", {
        at: r.at,
        wall: r.wall,
        speakerId: r.speakerId,
      });
  }
  // only when the drawing points at nothing softer
  if (hardness === "hard" && ![...found.values()].some((a) => a.dampens))
    add("soften");
  const effect = (a: Advice) =>
    a.kind === "rug" && hardness === "hard" ? HARD_ROOM_RUG : EFFECT[a.kind];
  return [...found.values()].sort((a, b) => effect(b) - effect(a));
}

export const roomAdvice = (plan: RoomPlan) =>
  allAdvice(plan).slice(0, MAX_ADVICE);
