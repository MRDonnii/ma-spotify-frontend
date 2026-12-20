// Places all over the room, for when people listen everywhere in it. Claude AI, 2026-12-20.
import { distance, isFree, onFurniture, solidWalls } from "./geometry";
import {
  APART,
  cm,
  headPosition,
  heightIn,
  KEY,
  seatPosition,
  shortfall,
  type MicPosition,
} from "./micPlace";
import { isSeating } from "./seats";
import {
  EAR_HEIGHT,
  STANDING_HEIGHT,
  type Point,
  type RoomPlan,
  type Seat,
} from "./types";

/** Even-ish numbers without a pattern, the same every time. */
const odd = (i: number, k: number) => {
  const v = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453;
  return v - Math.floor(v);
};
const PEOPLE_WITHIN = 1;
const STEP = 0.3;
/** Over and under the ordinary height, in turns. */
const HEIGHTS = [0, -0.25, 0.12, -0.12];

/** All over the room: each place as far as it can be from those already chosen, with the
 *  places where people are counting for more than bare floor. */
export function spreadPositions(
  plan: RoomPlan,
  seats: Seat[],
  guessed: boolean,
  count: number,
) {
  const { room, furniture } = plan;
  const out: MicPosition[] = [headPosition(plan, seats[0], guessed)];
  const seating = furniture.filter(isSeating);
  const spots: { p: Point; weight: number; sits: boolean; at?: MicPosition }[] =
    seats.slice(1).flatMap((seat, i) => {
      const at = seatPosition(plan, seat, i, []);
      const weight = 1.5 - Math.min(i, 8) * 0.03;
      return at ? [{ p: at, at, sits: true, weight }] : [];
    });
  let n = 0;
  for (let gx = STEP / 2; gx < room.width; gx += STEP)
    for (let gy = STEP / 2; gy < room.depth; gy += STEP) {
      n++;
      const p = {
        x: gx + (odd(n, 1) - 0.5) * STEP,
        y: gy + (odd(n, 2) - 0.5) * STEP,
      };
      if (!isFree(room, furniture, p)) continue;
      const people =
        seats.some((s) => distance(s, p) < PEOPLE_WITHIN) ||
        seating.some((f) => onFurniture(f, p, PEOPLE_WITHIN / 2));
      const sits = seating.some((f) => onFurniture(f, p));
      spots.push({ p, sits, weight: people ? 1 : 0.6 });
    }
  const walls = solidWalls(room);
  // a place with anything against it is only for when the good ones are used up
  const cost = spots.map((s) => {
    const short = shortfall(plan, s.p, walls);
    return short > 0.005 ? 20 + 20 * short : 0;
  });
  const used = new Set<number>();
  while (out.length < count) {
    let best = -1;
    let most = -Infinity;
    spots.forEach(({ p, weight }, i) => {
      if (used.has(i)) return;
      const far = Math.min(...out.map((o) => distance(o, p)));
      const value = far < APART ? far - 1000 : weight * far - cost[i];
      if (value > most) [most, best] = [value, i];
    });
    if (best < 0) break;
    used.add(best);
    const { p, sits, at } = spots[best];
    const up = HEIGHTS[out.length % HEIGHTS.length];
    const height = heightIn(
      plan,
      sits ? EAR_HEIGHT + up / 2 : STANDING_HEIGHT + up,
    );
    out.push(
      at ?? {
        ...p,
        height,
        textKey: `${KEY}.spread`,
        textArgs: [cm(p.x, 10), cm(p.y, 10), cm(height)],
        reasonKey: `${KEY}.why.spread`,
      },
    );
  }
  return out;
}
