// Where people sit: the seats that were drawn, or the ones the furniture has. Claude AI, 2026-12-20.
import {
  CHAIR_DEPTH,
  distance,
  frontOf,
  nearestFree,
  onFurniture,
  sameRoomLine,
  toRoom,
} from "./geometry";
import {
  BED_EAR_HEIGHT,
  EAR_HEIGHT,
  type Furniture,
  type FurnitureKind,
  type Point,
  type RoomPlan,
  type Seat,
} from "./types";

/** How far a head is from the back of a sofa, chair or bed. */
const HEAD_FROM_BACK = 0.35;
const ARMREST = 0.15;

/** Places side by side, the middle one first. */
function sideBySide(width: number, count: number): number[] {
  const each = width / count;
  return Array.from(
    { length: count },
    (_, i) => (i + 0.5) * each - width / 2,
  ).sort((a, b) => Math.abs(a) - Math.abs(b) || a - b);
}

/** The places a piece of furniture has, the best one first. */
export function seatsOf(f: Furniture): Seat[] {
  const head = -f.depth / 2 + HEAD_FROM_BACK;
  const sofa = (width: number) =>
    sideBySide(width - 2 * ARMREST, width >= 1.9 ? 3 : width >= 1.3 ? 2 : 1);
  let spots: Point[] = [];
  let earHeight = EAR_HEIGHT;
  switch (f.kind) {
    case "sofa":
      spots = sofa(f.width).map((x) => ({ x, y: head }));
      break;
    case "cornerSofa": {
      const side = f.side === "right" ? 1 : -1;
      spots = sofa(f.width).map((x) => ({ x, y: head }));
      spots.push({
        x: side * (f.width / 2 - HEAD_FROM_BACK),
        y: f.depth / 2 - HEAD_FROM_BACK,
      });
      break;
    }
    case "armchair":
      spots = [{ x: 0, y: head }];
      break;
    case "bed":
      earHeight = BED_EAR_HEIGHT;
      spots = sideBySide(f.width, f.width >= 1.4 ? 2 : 1).map((x) => ({
        x,
        y: head,
      }));
      break;
    case "diningTable": {
      const y = f.depth / 2 - CHAIR_DEPTH / 2;
      const along = sideBySide(
        f.width,
        Math.max(1, Math.min(4, Math.floor(f.width / 0.6))),
      );
      spots = along.flatMap((x) => [
        { x, y: -y },
        { x, y },
      ]);
      break;
    }
    default:
      return [];
  }
  return spots.map((p, i) => ({
    ...toRoom(f, p),
    id: `${f.id}-${i + 1}`,
    priority: i + 1,
    earHeight,
    furnitureId: f.id,
  }));
}

const SEATING: readonly FurnitureKind[] = [
  "sofa",
  "cornerSofa",
  "armchair",
  "bed",
  "diningTable",
];
export const isSeating = (f: Furniture) => SEATING.includes(f.kind);

const mainSpeakers = (plan: RoomPlan) =>
  plan.speakers.filter((s) => s.role !== "sub");
/** The middle between the speakers. */
export function speakerMiddle(plan: RoomPlan): Point | null {
  const all = mainSpeakers(plan).length ? mainSpeakers(plan) : plan.speakers;
  if (!all.length) return null;
  return {
    x: all.reduce((s, p) => s + p.x, 0) / all.length,
    y: all.reduce((s, p) => s + p.y, 0) / all.length,
  };
}

/** A likely seat in a room where nobody drew one: in front of the speakers, or a little off
 *  the middle. */
function guessedSeat(plan: RoomPlan): Point {
  const { room } = plan;
  const middle = speakerMiddle(plan);
  const s = mainSpeakers(plan)[0] ?? plan.speakers[0];
  if (middle && s) {
    const front = frontOf(s.rotation);
    const p = { x: middle.x + front.x * 2.5, y: middle.y + front.y * 2.5 };
    if (sameRoomLine(room, middle, p)) return p;
  }
  return { x: room.width * 0.45, y: room.depth * 0.6 };
}

export interface ResolvedSeats {
  /** the main seat first, every one of them at a place a head can be */
  seats: Seat[];
  /** nobody drew a seat, or furniture that has one */
  guessed: boolean;
}

/** The seats to measure at. Seats that were drawn win; for a whole sofa with one seat drawn
 *  its other places are added; with no seat drawn the furniture decides. */
export function resolveSeats(plan: RoomPlan): ResolvedSeats {
  const { room, furniture, use } = plan;
  let seats = [...plan.seats].sort((a, b) => a.priority - b.priority);
  let guessed = false;
  if (!seats.length) {
    const places = SEATING.flatMap((kind) =>
      furniture.filter((f) => f.kind === kind).map(seatsOf),
    );
    // "a sofa" is one of them, and not the chairs at the dining table as well
    seats = (use === "sofa" ? places.slice(0, 1) : places).flat();
  }
  if (plan.seats.length && use === "sofa") {
    const sofa = furniture.find(
      (f) =>
        f.id === seats[0].furnitureId ||
        (isSeating(f) && onFurniture(f, seats[0])),
    );
    for (const s of sofa ? seatsOf(sofa) : [])
      if (seats.every((o) => distance(o, s) > 0.4)) seats.push(s);
  }
  if (!seats.length) {
    guessed = true;
    seats = [{ ...guessedSeat(plan), id: "seat", priority: 1 }];
  }
  const free = seats.flatMap((s) => {
    const p = nearestFree(room, furniture, s);
    return p ? [{ ...s, ...p }] : [];
  });
  return { seats: free, guessed };
}

/** The way someone in a seat looks: out from the furniture, else to the speakers. */
export function facing(plan: RoomPlan, seat: Seat): Point {
  const f = plan.furniture.find(
    (o) => o.id === seat.furnitureId || (isSeating(o) && onFurniture(o, seat)),
  );
  if (f && f.kind !== "diningTable") return frontOf(f.rotation);
  const to = f ??
    speakerMiddle(plan) ?? { x: plan.room.width / 2, y: plan.room.depth / 2 };
  const d = distance(seat, to);
  return d < 0.05
    ? { x: 0, y: -1 }
    : { x: (to.x - seat.x) / d, y: (to.y - seat.y) / d };
}
