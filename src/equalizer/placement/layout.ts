// The room from above, in centimetres: x from the left wall, y from the wall behind the
// speakers. What is measured in it, and how that fits the advice. Claude AI, 2026-12-20.
import type { CmRange, Confidence } from "./catalogue";
import {
  adviceFor,
  heightAdvice,
  seatAdvice,
  toeAdvice,
  type Speaker,
} from "./resolve";

export interface Point {
  x: number;
  y: number;
}
/** A speaker: its middle, and how many degrees it is turned in (for one: to the right). */
export interface Spot extends Point {
  toe: number;
}
export interface RoomSize {
  width: number;
  length: number;
  height?: number;
}
export interface Layout {
  room: RoomSize;
  /** left and right, or one */
  speakers: Spot[];
  seat: Point;
  /** how high a single speaker stands */
  height?: number;
}

export const ROOM_LIMITS = { min: 150, max: 1500 };
export const CEILING_LIMITS = { min: 180, max: 600 };
export const HEIGHT_LIMITS = { min: 0, max: 250 };
export const TOE_LIMITS = { min: -45, max: 60 };
/** the seat never closer to a wall than this: half a chair */
export const SEAT_MARGIN = 30;
/** speakers as different as this still count as alike */
const ALIKE_CM = 3;
const ALIKE_DEG = 3;
const BALANCE: CmRange = { min: 0, ideal: null, max: 5 };
const DEFAULT_HEIGHT = 90;

export const clamp = (v: number, min: number, max: number) =>
  Math.min(Math.max(v, min), Math.max(min, max));
export const distance = (a: Point, b: Point) =>
  Math.hypot(a.x - b.x, a.y - b.y);
const round = Math.round;
/** half centimetres, so that a speaker of an odd width still stands on whole ones */
const half = (v: number) => round(v * 2) / 2;

/** Which way is "in" for a speaker: the left one turns right. */
const inward = (index: number) => (index === 0 ? 1 : -1);
/** The direction a speaker points, degrees; 0 is straight out, positive to the right. */
export const heading = (layout: Layout, index: number) =>
  layout.speakers[index].toe * inward(index);
/** How many degrees in from straight ahead a point is, seen from a speaker. */
export function angleTo(layout: Layout, index: number, p: Point): number {
  const s = layout.speakers[index];
  return ((Math.atan2(p.x - s.x, p.y - s.y) * 180) / Math.PI) * inward(index);
}

/** Speakers and seat inside the walls, the speakers not through each other. */
export function keepInside<T extends Layout>(layout: T, s: Speaker): T {
  const { width, length } = layout.room;
  const [hw, hd] = [s.width / 2, s.depth / 2];
  const inside = (p: Spot, from: number, to: number): Spot => ({
    x: half(clamp(p.x, from + hw, to - hw)),
    y: half(clamp(p.y, hd, length - hd)),
    toe: round(clamp(p.toe, TOE_LIMITS.min, TOE_LIMITS.max)),
  });
  const [a, b] = layout.speakers;
  let speakers: Spot[];
  if (b) {
    const left = inside(a, 0, width - s.width);
    speakers = [left, inside(b, Math.min(left.x + hw, width - s.width), width)];
  } else {
    speakers = [inside(a, 0, width)];
  }
  return {
    ...layout,
    speakers,
    seat: {
      x: round(clamp(layout.seat.x, SEAT_MARGIN, width - SEAT_MARGIN)),
      y: round(clamp(layout.seat.y, SEAT_MARGIN, length - SEAT_MARGIN)),
    },
  };
}

/** Where a speaker may well stand before anybody thought about it. */
export function startLayout(s: Speaker, room?: RoomSize): Layout {
  const size = room ?? { width: 420, length: s.pair ? 500 : 400 };
  const y = s.depth / 2 + (s.pair ? 25 : 2);
  return keepInside(
    {
      room: size,
      speakers: s.pair
        ? [
            { x: size.width * 0.2, y, toe: 0 },
            { x: size.width * 0.8, y, toe: 0 },
          ]
        : [{ x: size.width * 0.15, y, toe: 0 }],
      seat: { x: size.width / 2, y: size.length * 0.72 },
      ...(s.pair ? {} : { height: DEFAULT_HEIGHT }),
    },
    s,
  );
}

/** The other speaker as the mirror image of the one at `from`. */
export function mirrored<T extends Layout>(layout: T, from: number): T {
  if (layout.speakers.length < 2) return layout;
  const other = {
    ...layout.speakers[from],
    x: layout.room.width - layout.speakers[from].x,
  };
  return {
    ...layout,
    speakers:
      from === 0 ? [layout.speakers[0], other] : [other, layout.speakers[1]],
  };
}

// ---------- measuring ----------
export type Status = "ok" | "near" | "off" | "free";
export type MeasureKey =
  "rear" | "side" | "between" | "seat" | "toe" | "balance" | "level" | "height";
export type MeasureSide = "left" | "right" | null;

export interface Measure {
  key: MeasureKey;
  /** which speaker (or wall, for one speaker) it is about */
  side: MeasureSide;
  value: number;
  unit: "cm" | "deg";
  range: CmRange | null;
  status: Status;
  /** how much more (+) or less (-) it takes to get inside the range */
  change: number;
  from: Confidence;
  noMakerNumber: boolean;
  line?: [Point, Point];
}

const NEAR_BELOW = 0.25;
const NEAR_ABOVE = 0.5;
const NEAR_CM = 5;
const NEAR_DEG = 8;

/** How a value fits a range: inside, nearly, or not. */
export function judge(
  value: number,
  range: CmRange | null,
  unit: "cm" | "deg" = "cm",
): { status: Status; change: number } {
  if (!range) return { status: "free", change: 0 };
  const over = range.max === null ? 0 : value - range.max;
  const under = range.min - value;
  if (under <= 0 && over <= 0) return { status: "ok", change: 0 };
  const change = under > 0 ? under : -over;
  const slack =
    unit === "deg"
      ? NEAR_DEG
      : Math.max(
          NEAR_CM,
          under > 0 ? range.min * NEAR_BELOW : range.max! * NEAR_ABOVE,
        );
  return { status: Math.abs(change) <= slack ? "near" : "off", change };
}

const SIDES = ["left", "right"] as const;

export const rearGap = (spot: Point, s: Speaker) => round(spot.y - s.depth / 2);
/** From the speaker's side to its own side wall; one speaker: to the nearest. */
export function sideGap(layout: Layout, index: number, s: Speaker) {
  const { x } = layout.speakers[index];
  const left = x - s.width / 2;
  const right = layout.room.width - x - s.width / 2;
  const toLeft = s.pair ? index === 0 : left <= right;
  return { toLeft, gap: round(toLeft ? left : right) };
}

export function measure(layout: Layout, s: Speaker): Measure[] {
  const out: Measure[] = [];
  const add = (
    key: MeasureKey,
    side: MeasureSide,
    value: number,
    advice: Pick<Measure, "range" | "from" | "noMakerNumber">,
    line?: [Point, Point],
    unit: "cm" | "deg" = "cm",
  ) =>
    out.push({
      key,
      side,
      value,
      unit,
      ...judge(value, advice.range, unit),
      range: advice.range,
      from: advice.from,
      noMakerNumber: advice.noMakerNumber,
      line,
    });
  const general = { from: "general" as const, noMakerNumber: false };
  const { speakers, seat, room } = layout;

  const rear = adviceFor(s, "rearWallCm");
  speakers.forEach((spot, i) =>
    add("rear", s.pair ? SIDES[i] : null, rearGap(spot, s), rear, [
      { x: spot.x, y: 0 },
      { x: spot.x, y: spot.y - s.depth / 2 },
    ]),
  );
  const side = adviceFor(s, "sideWallCm");
  speakers.forEach((spot, i) => {
    const { toLeft, gap } = sideGap(layout, i, s);
    const edge = spot.x + (toLeft ? -1 : 1) * (s.width / 2);
    add("side", toLeft ? "left" : "right", gap, side, [
      { x: toLeft ? 0 : room.width, y: spot.y },
      { x: edge, y: spot.y },
    ]);
  });

  if (speakers.length < 2) {
    const advice = seatAdvice(s, 0);
    if (advice.range)
      add("seat", null, round(distance(speakers[0], seat)), advice, [
        speakers[0],
        seat,
      ]);
    add("height", null, layout.height ?? DEFAULT_HEIGHT, {
      range: heightAdvice(s),
      ...general,
    });
    return out;
  }

  const [a, b] = speakers;
  const between = round(distance(a, b));
  const [toA, toB] = [distance(a, seat), distance(b, seat)];
  add("between", null, between, adviceFor(s, "betweenSpeakersCm"), [a, b]);
  add("seat", null, round((toA + toB) / 2), seatAdvice(s, between), [b, seat]);
  const from = s.entry.fieldConfidence.toeIn ?? "general";
  speakers.forEach((spot, i) => {
    const range = toeAdvice(s, angleTo(layout, i, seat));
    if (range)
      add(
        "toe",
        SIDES[i],
        spot.toe,
        { range, from, noMakerNumber: !s.entry.general && from !== "maker" },
        undefined,
        "deg",
      );
  });
  add(
    "balance",
    toA < toB ? "left" : "right",
    round(Math.abs(toA - toB)),
    { range: BALANCE, ...general },
    [a, seat],
  );
  const apart = Math.abs(a.y - b.y);
  if (apart > ALIKE_CM || Math.abs(a.toe - b.toe) > ALIKE_DEG)
    out.push({
      key: "level",
      side: null,
      value: round(apart),
      unit: "cm",
      range: null,
      status: "near",
      change: 0,
      ...general,
    });
  return out;
}
