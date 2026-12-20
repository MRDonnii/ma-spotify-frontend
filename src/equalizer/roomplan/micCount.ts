// How many microphone positions are worth the trouble. Claude AI, 2026-12-20.
import { floorArea } from "./geometry";
import type { ListeningUse, Room } from "./types";

export const MAX_POSITIONS = 12;
/** m²: from here a room counts as large, and as very large. */
const LARGE = 35;
const VERY_LARGE = 55;

export interface CountAdvice {
  count: number;
  /** a text under equalizer.roomplan.count */
  reasonKey: string;
}

const reason = (count: number, key: string): CountAdvice => ({
  count,
  reasonKey: `equalizer.roomplan.count.${key}`,
});

/** More positions make the result hold for a larger area, not more exact at one seat. */
export function recommendCount(input: {
  use: ListeningUse;
  /** left out when no room was drawn */
  room?: Room;
  /** how many places people sit, when known */
  seats?: number;
}): CountAdvice {
  const { use, room, seats = 0 } = input;
  if (use === "chair") return reason(3, "chair");
  const area = room ? floorArea(room) : 0;
  const open = !!room?.openings.some((o) => o.kind === "open");
  if (area >= VERY_LARGE && use !== "sofa") return reason(12, "very_large");
  const large = area >= LARGE || open;
  if (use === "sofa")
    return large ? reason(7, "sofa_large") : reason(5, "sofa");
  if (large) return reason(9, "large");
  if (use === "everywhere") return reason(7, "everywhere");
  return seats > 4 ? reason(9, "many_seats") : reason(7, "several");
}
