// Where to hold the microphone in a drawn room: the suggestion, with the points the user has
// moved. For the guide and for the measuring page. Claude AI, 2026-12-20.
import { recommendCount } from "../roomplan/micCount";
import type { MicPosition } from "../roomplan/micPlace";
import { suggestMicPositions } from "../roomplan/micPositions";
import type { RoomPlan } from "../roomplan/types";
import { toRoomPlan, type Placement } from "./placementData";

export interface MicPoint extends MicPosition {
  /** put somewhere else by the user */
  moved: boolean;
}
export interface MicPlan {
  plan: RoomPlan;
  recommended: ReturnType<typeof recommendCount>;
  count: number;
  points: MicPoint[];
}

/** `count`: how many; left out: what the user chose, else what is recommended. */
export function micPlan(p: Placement, count?: number): MicPlan {
  const plan = toRoomPlan(p);
  const recommended = recommendCount({
    use: plan.use,
    room: plan.room,
    seats: plan.seats.length,
  });
  const n = count ?? p.micCount ?? recommended.count;
  return {
    plan,
    recommended,
    count: n,
    points: suggestMicPositions({ ...plan, count: n }).map((point, i) =>
      p.mics[i]
        ? { ...point, ...p.mics[i], moved: true }
        : { ...point, moved: false },
    ),
  };
}
