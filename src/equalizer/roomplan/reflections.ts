// The first reflection from the side walls, by mirror image: a speaker mirrored in a wall is
// seen from the seat exactly where its sound hits that wall. Claude AI, 2026-12-20.
import {
  crossesFurniture,
  distance,
  frontOf,
  heightOf,
  onFurniture,
  openingAt,
  roomWalls,
  sameRoomLine,
  type Wall,
} from "./geometry";
import type { Point, RoomPlan, RoomSpeaker, Seat, WallId } from "./types";

export interface Reflection {
  speakerId: string;
  wall: WallId;
  at: Point;
  window: boolean;
}

/** A reflection that comes this much later has lost its strength: about 15 ms. */
const MAX_DETOUR = 5;
/** Things this close in front of a wall, and at least this high, cover it. */
const COVERS_WITHIN = 0.35;
const COVERS_FROM = 1.2;

/** Where a speaker's sound meets a wall on its way to the seat, or null if it does not. */
export function mirrorPoint(wall: Wall, from: Point, to: Point): Point | null {
  const side = (p: Point) =>
    (p.x - wall.from.x) * wall.normal.x + (p.y - wall.from.y) * wall.normal.y;
  const [a, b] = [side(from), side(to)];
  if (a <= 0 || b <= 0) return null;
  const t = a / (a + b);
  const at = {
    x:
      from.x -
      wall.normal.x * a +
      (to.x - from.x + wall.normal.x * (a - b)) * t,
    y:
      from.y -
      wall.normal.y * a +
      (to.y - from.y + wall.normal.y * (a - b)) * t,
  };
  const inside =
    at.x >= wall.from.x - 1e-9 &&
    at.x <= wall.to.x + 1e-9 &&
    at.y >= wall.from.y - 1e-9 &&
    at.y <= wall.to.y + 1e-9;
  return inside ? at : null;
}

/** The bare, hard places on the walls where the sound is thrown to a seat, the strongest
 *  first. Walls nobody knows the surface of are left out, apart from their windows. */
export function firstReflections(
  plan: RoomPlan,
  speakers: RoomSpeaker[],
  seat: Seat,
): Reflection[] {
  const { room, furniture } = plan;
  const out: (Reflection & { detour: number })[] = [];
  for (const s of speakers) {
    const direct = distance(s, seat);
    if (direct < 0.5 || !sameRoomLine(room, s, seat)) continue;
    const front = frontOf(s.rotation);
    for (const wall of roomWalls(room)) {
      const at = mirrorPoint(wall, s, seat);
      if (!at) continue;
      const detour = distance(s, at) + distance(at, seat) - direct;
      if (detour > MAX_DETOUR) continue;
      // a step off the wall, so its own line does not count as leaving the room
      const near = {
        x: at.x + wall.normal.x * 0.01,
        y: at.y + wall.normal.y * 0.01,
      };
      if (!sameRoomLine(room, s, near) || !sameRoomLine(room, near, seat))
        continue;
      // behind the speaker little is played, and behind the seat it is another matter
      const ahead = (at.x - s.x) * front.x + (at.y - s.y) * front.y;
      const side =
        (at.x - seat.x) * (s.x - seat.x) + (at.y - seat.y) * (s.y - seat.y);
      if (ahead <= 0 || side <= 0) continue;
      const opening = openingAt(room, wall, at);
      if (opening && opening.kind !== "window") continue;
      const { walls } = room.surfaces;
      if (!opening && (walls === "unknown" || walls === "panels")) continue;
      const tall = furniture.filter((f) => heightOf(f) >= COVERS_FROM);
      if (tall.some((f) => onFurniture(f, near, COVERS_WITHIN))) continue;
      if (
        tall.some(
          (f) =>
            crossesFurniture(f, s, near) || crossesFurniture(f, near, seat),
        )
      )
        continue;
      out.push({
        speakerId: s.id,
        wall: wall.id,
        at,
        window: !!opening,
        detour,
      });
    }
  }
  return out
    .sort((a, b) => a.detour - b.detour)
    .map(({ detour: _, ...r }) => r);
}
