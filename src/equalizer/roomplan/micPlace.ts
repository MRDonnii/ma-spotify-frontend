// One place for the microphone: what speaks against it, the best one near a head, and how to
// get there in words. Claude AI, 2026-12-20.
import {
  clamp,
  distance,
  isFree,
  sameRoomLine,
  solidWalls,
  wallDistance,
  type Wall,
} from "./geometry";
import { facing } from "./seats";
import { EAR_HEIGHT, type Point, type RoomPlan, type Seat } from "./types";

export interface MicPosition extends Point {
  /** above the floor */
  height: number;
  seatId?: string;
  /** what to do, with numbers in cm */
  textKey: string;
  textArgs: number[];
  /** why here */
  reasonKey: string;
}

export const KEY = "equalizer.roomplan.mic";
export const WALL_MARGIN = 0.5;
export const SPEAKER_MARGIN = 1;
/** The middle of the room, where every other standing wave has a hole. */
const CENTRE_MARGIN = 0.08;
export const APART = 0.25;

/** At the other seats: near the head, not exactly at it, and not all at one height. */
export const AT_SEAT: readonly [number, number, number][] = [
  [0.07, 0.05, 0.04],
  [-0.06, 0.08, -0.05],
  [0.04, -0.06, 0.09],
  [-0.08, 0.03, 0],
];

export const DIRECTIONS = [
  "forward",
  "forward_right",
  "right",
  "back_right",
  "back",
  "back_left",
  "left",
  "forward_left",
] as const;

export const cm = (m: number, step = 5) => Math.round((m * 100) / step) * step;
export const heightIn = (plan: RoomPlan, h: number) =>
  clamp(h, 0.5, plan.room.height - 0.2);

/** What speaks against a place, in metres it falls short; 0 is a good one. */
export function shortfall(
  plan: RoomPlan,
  p: Point,
  walls: Wall[] = solidWalls(plan.room),
): number {
  const { room } = plan;
  let sum = Math.max(0, WALL_MARGIN - wallDistance(room, p, walls));
  for (const s of plan.speakers)
    sum += Math.max(0, SPEAKER_MARGIN - distance(s, p));
  const off = Math.min(
    Math.abs(p.x - room.width / 2),
    Math.abs(p.y - room.depth / 2),
  );
  return sum + 0.5 * Math.max(0, CENTRE_MARGIN - off);
}

/** How much nearer than APART a place is to one already chosen (height counts too). */
const crowding = (chosen: MicPosition[], p: Point, height: number) =>
  Math.max(
    0,
    ...chosen.map((c) => APART - Math.hypot(distance(c, p), c.height - height)),
  );

export interface Spot extends Point {
  height: number;
}

/** The place near a head that is closest to the wished one and has nothing against it. */
export function around(
  plan: RoomPlan,
  seat: Seat,
  wish: readonly [number, number, number],
  radii: [number, number],
  chosen: MicPosition[],
): Spot | null {
  const look = facing(plan, seat);
  const at = (right: number, forward: number): Point => ({
    x: seat.x - look.y * right + look.x * forward,
    y: seat.y + look.x * right + look.y * forward,
  });
  const height = heightIn(plan, (seat.earHeight ?? EAR_HEIGHT) + wish[2]);
  const wished = at(wish[0], wish[1]);
  const candidates = [wished];
  // turned an odd step each ring, so a replacement does not land on a grid either
  for (
    let r = radii[0], turn = 0.4;
    r <= radii[1] + 1e-9;
    r += 0.05, turn += 1.1
  )
    for (let i = 0; i < 16; i++) {
      const a = turn + (i * Math.PI) / 8;
      candidates.push(at(r * Math.cos(a), r * Math.sin(a)));
    }
  const walls = solidWalls(plan.room);
  let best: Point | null = null;
  let least = Infinity;
  for (const p of candidates) {
    if (!isFree(plan.room, plan.furniture, p)) continue;
    if (!sameRoomLine(plan.room, seat, p)) continue;
    const cost =
      100 * (shortfall(plan, p, walls) + 2 * crowding(chosen, p, height)) +
      distance(p, wished);
    if (cost < least) [least, best] = [cost, p];
  }
  return best && { x: best.x, y: best.y, height };
}

/** The way from a head to a place, in the words of someone sitting there. */
export function direction(plan: RoomPlan, seat: Seat, p: Point): string {
  const look = facing(plan, seat);
  const [dx, dy] = [p.x - seat.x, p.y - seat.y];
  const forward = dx * look.x + dy * look.y;
  const right = -dx * look.y + dy * look.x;
  const turn = Math.round(Math.atan2(right, forward) / (Math.PI / 4));
  return DIRECTIONS[(turn + 8) % 8];
}

export function headPosition(
  plan: RoomPlan,
  seat: Seat,
  guessed: boolean,
): MicPosition {
  const height = heightIn(plan, seat.earHeight ?? EAR_HEIGHT);
  return {
    x: seat.x,
    y: seat.y,
    height,
    seatId: seat.id,
    textKey: `${KEY}.${guessed ? "main_guessed" : "main"}`,
    textArgs: [cm(height)],
    reasonKey: `${KEY}.why.main`,
  };
}

export function seatPosition(
  plan: RoomPlan,
  seat: Seat,
  k: number,
  chosen: MicPosition[],
): MicPosition | null {
  const spot = around(
    plan,
    seat,
    AT_SEAT[k % AT_SEAT.length],
    [0.05, 0.2],
    chosen,
  );
  if (!spot) return null;
  return {
    ...spot,
    seatId: seat.id,
    textKey: `${KEY}.seat`,
    textArgs: [cm(spot.height)],
    reasonKey: `${KEY}.why.seat`,
  };
}
