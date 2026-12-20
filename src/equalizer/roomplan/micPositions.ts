// Where to hold the microphone. The main seat first, then close around that head, then the
// other seats: in that order any first few are the best few, so one can stop early or go on.
//
// The places around a head are deliberately uneven and at different heights. Points on a grid,
// or on a line through the middle of the room, can all sit in the same peak or the same hole of
// a standing wave; uneven ones average it out. Claude AI, 2026-12-20.
import { clamp, distance, insideRoom } from "./geometry";
import { MAX_POSITIONS } from "./micCount";
import {
  around,
  cm,
  direction,
  DIRECTIONS,
  headPosition,
  KEY,
  seatPosition,
  type MicPosition,
} from "./micPlace";
import { spreadPositions } from "./micSpread";
import { resolveSeats } from "./seats";
import {
  EAR_HEIGHT,
  type ListeningUse,
  type RoomPlan,
  type Seat,
} from "./types";

/** How far from a head. */
const [NEAR, FAR] = [0.3, 0.6];

/** Around a head: to the right, forward, and up, in metres. Every first few of them are
 *  spread to both sides. */
const AROUND: readonly [number, number, number][] = [
  [-0.38, 0.13, 0.08],
  [0.44, -0.09, -0.07],
  [0.12, 0.47, 0.14],
  [-0.21, -0.29, -0.12],
  [0.31, 0.27, 0.02],
  [-0.49, 0.31, -0.05],
  [0.27, -0.38, 0.17],
  [-0.14, 0.33, -0.15],
  [0.55, 0.16, 0.11],
  [-0.53, -0.14, 0.15],
  [-0.06, 0.58, -0.03],
];
function aroundPosition(
  plan: RoomPlan,
  seat: Seat,
  k: number,
  main: boolean,
  chosen: MicPosition[],
): MicPosition | null {
  const wish = AROUND[k % AROUND.length];
  const spot =
    around(plan, seat, wish, [NEAR, FAR], chosen) ??
    around(plan, seat, wish, [0.15, 1], chosen);
  if (!spot) return null;
  return {
    ...spot,
    seatId: seat.id,
    textKey: `${KEY}.${main ? "around" : "seat_around"}.${direction(plan, seat, spot)}`,
    textArgs: [cm(distance(seat, spot)), cm(spot.height)],
    reasonKey: `${KEY}.why.${k === 0 ? "around" : "uneven"}`,
  };
}

/** Around the main head, then the other seats, then around again in turns. */
function bySeat(
  plan: RoomPlan,
  seats: Seat[],
  guessed: boolean,
  count: number,
) {
  const out: MicPosition[] = [headPosition(plan, seats[0], guessed)];
  const add = (p: MicPosition | null) => {
    if (p && out.length < count) out.push(p);
  };
  const others = plan.use === "chair" ? [] : seats.slice(1);
  const main = (k: number) => add(aroundPosition(plan, seats[0], k, true, out));
  main(0);
  main(1);
  others.forEach((s, i) => {
    if (out.length < count) add(seatPosition(plan, s, i, out));
  });
  for (let k = 0; k < AROUND.length && out.length < count; k++) {
    if (k + 2 < AROUND.length) main(k + 2);
    others.forEach((s, i) => {
      if (out.length < count) add(aroundPosition(plan, s, k + i, false, out));
    });
  }
  return out;
}

export const limitCount = (count: number) =>
  clamp(Math.round(count) || 1, 1, MAX_POSITIONS);

/** The places to measure at, in order. Asking for more only adds to the end. Fewer come back
 *  only where a room has no free floor left. */
export function suggestMicPositions(
  plan: RoomPlan & { count: number },
): MicPosition[] {
  const count = limitCount(plan.count);
  const { seats, guessed } = resolveSeats(plan);
  if (!seats.length || !insideRoom(plan.room, seats[0])) return [];
  return plan.use === "everywhere"
    ? spreadPositions(plan, seats, guessed, count)
    : bySeat(plan, seats, guessed, count);
}

// ---------- without a drawn room ----------
/** What to do at a step when only the use is known. */
export type MicStep = Omit<MicPosition, "x" | "y" | "height" | "seatId">;

const step = (text: string, why: string, args: number[] = []): MicStep => ({
  textKey: `${KEY}.${text}`,
  textArgs: args,
  reasonKey: `${KEY}.why.${why}`,
});

/** Around a head in words, from the same offsets as in a drawn room. */
function generalAround(k: number): MicStep {
  const [right, forward, up] = AROUND[k];
  const turn = Math.round(Math.atan2(right, forward) / (Math.PI / 4));
  return step(
    `around.${DIRECTIONS[(turn + 8) % 8]}`,
    k === 0 ? "around" : "uneven",
    [cm(Math.hypot(right, forward)), cm(EAR_HEIGHT + up)],
  );
}

/** The steps for a room nobody drew. */
export function generalMicSteps(input: {
  use: ListeningUse;
  count: number;
}): MicStep[] {
  const out: MicStep[] = [step("main", "main", [cm(EAR_HEIGHT)])];
  const rest = AROUND.map((_, k) => generalAround(k));
  if (input.use === "chair") out.push(...rest);
  else if (input.use === "everywhere") {
    const places = ["walk", "other_side", "door", "table", "far"];
    for (const p of places) out.push(step(`general.${p}`, "spread"));
    out.push(...rest);
  } else {
    out.push(...rest.slice(0, 2));
    const key = input.use === "sofa" ? "sofa" : "seat";
    for (const n of [1, 2]) out.push(step(`general.${key}_${n}`, "seat"));
    out.push(rest[2]);
    if (input.use === "several")
      for (const n of [3, 4]) out.push(step(`general.seat_${n}`, "seat"));
    out.push(...rest.slice(3));
  }
  return out.slice(0, limitCount(input.count));
}
