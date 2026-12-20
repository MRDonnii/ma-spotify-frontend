// The chosen try becomes the room's EQ: its measurement joins the room's list, a fresh version
// is made from it, and what was measured in the old place is set apart. Claude AI, 2026-12-20.
import type { EqModel } from "../model";
import type { useRoomPage } from "../rooms/useRoomPage";
import { setApartOlder } from "./tries";
import type { ChosenTry } from "./useMoves";
import { placeUsed } from "./useMoveStore";

type RoomPage = Pick<
  ReturnType<typeof useRoomPage>,
  "room" | "rooms" | "keepMeasurement" | "use"
>;

let running = false;

/** Says whether the speaker plays the new EQ. */
export async function adoptTry(
  page: RoomPage,
  playerId: string,
  model: EqModel,
  chosen: ChosenTry,
): Promise<boolean> {
  if (running) return false;
  running = true;
  try {
    const { measurement } = chosen;
    const known = () =>
      page.room.value.measurements.some((m) => m.id === measurement.id);
    if (!known() && !(await page.keepMeasurement(measurement, null)))
      return false;
    // the page went on to another speaker meanwhile: it must not get this one's EQ
    if (!known()) return false;
    if (!(await page.use(model, measurement.id))) return false;
    if (chosen.setApart)
      await page.rooms.updateRoom(playerId, (room) =>
        setApartOlder(room, measurement.id),
      );
    await placeUsed(playerId, chosen.try.place);
    return true;
  } finally {
    running = false;
  }
}
