// The speaker placement guide keeps its drawing in centimetres, with a speaker's turn counted
// inwards. This makes a room plan of it, so a room is only drawn once. Claude AI, 2026-12-20.
import {
  ROOM_HEIGHT,
  type ListeningUse,
  type Point,
  type Room,
  type RoomPlan,
} from "./types";

/** What is needed of the guide's drawing: centimetres, y from the wall behind the speakers. */
export interface PlacementLayout {
  room: { width: number; length: number; height?: number };
  /** left and right, or one; `toe` in degrees inwards (one speaker: to the right) */
  speakers: (Point & { toe: number })[];
  seat: Point;
  /** of a single speaker */
  height?: number;
}

export function planFromPlacement(
  layout: PlacementLayout,
  more: Partial<Pick<RoomPlan, "furniture" | "seats" | "use">> & {
    room?: Partial<Room>;
  } = {},
): RoomPlan {
  const { room, speakers, seat, height } = layout;
  const m = (cm: number) => cm / 100;
  const use: ListeningUse = more.use ?? "chair";
  return {
    room: {
      openings: [],
      surfaces: { floor: "unknown", walls: "unknown", ceiling: "unknown" },
      ...more.room,
      width: m(room.width),
      depth: m(room.length),
      height: room.height ? m(room.height) : (more.room?.height ?? ROOM_HEIGHT),
    },
    furniture: more.furniture ?? [],
    speakers: speakers.map((s, i) => ({
      id: `speaker-${i + 1}`,
      x: m(s.x),
      y: m(s.y),
      // clockwise turns a speaker that plays down the drawing to the left
      rotation: i === 0 ? -s.toe : s.toe,
      ...(height && speakers.length === 1 ? { height: m(height) } : {}),
    })),
    seats: more.seats ?? [
      { id: "seat", x: m(seat.x), y: m(seat.y), priority: 1 },
    ],
    use,
  };
}
