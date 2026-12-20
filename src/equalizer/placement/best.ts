// The best placement a room allows: every sensible spot is tried, and the one that breaks the
// least of the advice wins. Nothing here knows a speaker by name. Claude AI, 2026-12-20.
import type { CmRange } from "./catalogue";
import {
  angleTo,
  clamp,
  judge,
  keepInside,
  measure,
  SEAT_MARGIN,
  type Layout,
  type Measure,
} from "./layout";
import {
  adviceFor,
  heightAdvice,
  seatAdvice,
  seatGoal,
  toeAdvice,
  type Speaker,
} from "./resolve";

const STEP_CM = 5;
const MAX_GAP = 250;
const MAX_SEAT = 600;
/** what breaking each piece of advice costs: the wall behind matters the most */
const WEIGHT = { rear: 3, side: 2, between: 2, seat: 2.5 };
/** air behind the listener, and not exactly midway, where the lowest bass goes missing */
const BEHIND_SEAT: CmRange = { min: 60, ideal: null, max: null };
const MIDWAY = 0.04;
const MIDWAY_COST = 0.15;

/** 0 at the ideal, below 1 inside the range, above 1 outside it. */
function cost(value: number, range: CmRange | null, towardsMin = false) {
  if (!range) return 0;
  const { status, change } = judge(value, range);
  if (status !== "ok")
    return (
      1 +
      (change > 0
        ? (4 * change) / Math.max(range.min, 20)
        : (-2 * change) / Math.max(range.max ?? 0, 20))
    );
  const target = range.ideal ?? (towardsMin ? range.min : null);
  return target === null
    ? 0
    : Math.min(0.9, (0.6 * Math.abs(value - target)) / Math.max(target, 20));
}

const steps = (from: number, to: number, also: (number | null)[] = []) => {
  const list = also.filter(
    (v): v is number => v !== null && v >= from && v <= to,
  );
  for (let v = from; v <= to; v += STEP_CM) list.push(v);
  return list;
};

function bestPair<T extends Layout>(
  layout: T,
  s: Speaker,
  moveSeat: boolean,
): T {
  const { width, length } = layout.room;
  const rear = adviceFor(s, "rearWallCm").range;
  const side = adviceFor(s, "sideWallCm").range;
  const between = adviceFor(s, "betweenSpeakersCm").range;
  const middle = moveSeat ? width / 2 : layout.seat.x;
  const space = 2 * Math.min(middle, width - middle) - s.width;
  const gaps = steps(0, Math.min(MAX_GAP, length - s.depth - SEAT_MARGIN), [
    rear?.min ?? null,
    rear?.ideal ?? null,
  ]);
  const least = s.width + STEP_CM;
  const apart = steps(least, Math.max(least, space), [between?.ideal ?? null]);
  let best = { cost: Infinity, gap: 0, apart: least, seatY: layout.seat.y };
  for (const b of apart) {
    const sideGap = Math.min(middle, width - middle) - (b + s.width) / 2;
    const bCost =
      WEIGHT.side * cost(sideGap, side) + WEIGHT.between * cost(b, between);
    if (bCost >= best.cost) continue;
    const seatRange = seatGoal(s, b);
    for (const gap of gaps) {
      const gCost = bCost + WEIGHT.rear * cost(gap, rear, true);
      if (gCost >= best.cost) continue;
      const y = gap + s.depth / 2;
      const seats = moveSeat
        ? steps(y + SEAT_MARGIN, Math.min(length - SEAT_MARGIN, y + MAX_SEAT))
        : [layout.seat.y];
      for (const seatY of seats) {
        const away = Math.hypot(b / 2, seatY - y);
        const total =
          gCost +
          WEIGHT.seat * cost(away, seatRange) +
          (moveSeat
            ? cost(length - seatY, BEHIND_SEAT) +
              (Math.abs(seatY / length - 0.5) < MIDWAY ? MIDWAY_COST : 0)
            : 0);
        if (total < best.cost) best = { cost: total, gap, apart: b, seatY };
      }
    }
  }
  const y = best.gap + s.depth / 2;
  return {
    ...layout,
    speakers: [
      { x: middle - best.apart / 2, y, toe: 0 },
      { x: middle + best.apart / 2, y, toe: 0 },
    ],
    seat: { x: middle, y: best.seatY },
  };
}

function bestSingle<T extends Layout>(
  layout: T,
  s: Speaker,
  moveSeat: boolean,
): T {
  const { width, length } = layout.room;
  const rear = adviceFor(s, "rearWallCm").range;
  const side = adviceFor(s, "sideWallCm").range?.min ?? 0;
  const clear = side + s.width / 2;
  const x =
    clear * 2 > width ? width / 2 : clamp(layout.seat.x, clear, width - clear);
  const y = (rear?.ideal ?? rear?.min ?? 0) + s.depth / 2;
  const tall = heightAdvice(s);
  const away = seatAdvice(s, 0).range;
  const seatY =
    away && clamp(layout.seat.y, y + away.min, y + (away.max ?? Infinity));
  return {
    ...layout,
    speakers: [{ x, y, toe: 0 }],
    ...(seatY && moveSeat
      ? { seat: { x, y: Math.min(seatY, length - SEAT_MARGIN) } }
      : {}),
    height: clamp(layout.height ?? 0, tall.min, tall.max ?? Infinity),
  };
}

export interface Best<T extends Layout> {
  layout: T;
  /** the advice this room has no space for */
  compromises: Measure[];
}

/** `moveSeat`: the seat may be moved too. Otherwise the speakers are placed around it. */
export function bestPlacement<T extends Layout>(
  layout: T,
  s: Speaker,
  moveSeat = true,
): Best<T> {
  const placed = keepInside(
    s.pair ? bestPair(layout, s, moveSeat) : bestSingle(layout, s, moveSeat),
    s,
  );
  const turned: T = {
    ...placed,
    speakers: placed.speakers.map((spot, i) => ({
      ...spot,
      toe: toeAdvice(s, angleTo(placed, i, placed.seat))?.ideal ?? 0,
    })),
  };
  return {
    layout: turned,
    compromises: measure(turned, s).filter(
      (m) => m.status === "near" || m.status === "off",
    ),
  };
}
