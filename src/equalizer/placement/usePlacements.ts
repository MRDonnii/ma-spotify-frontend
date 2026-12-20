// The placements in a user preference of their own, so they follow the user to every device.
// A change is made to what the server has now, and only to the one player's part of it.
// Claude AI, 2026-12-20.
import {
  refreshCurrentUser,
  setUserPreference,
} from "@/composables/userPreferences";
import { api } from "@/plugins/api";
import { store } from "@/plugins/store";
import { matchModel } from "./catalogue";
import { readPlacement, toRoomPlan, type Placement } from "./placementData";
import { resolveSpeaker } from "./resolve";

export const PLACEMENT_PREFERENCE_KEY = "equalizer_placement";
const VERSION = 1;

type Stored = { v: number; players: Record<string, unknown> };
function stored(): Stored {
  const raw = store.currentUser?.preferences?.[PLACEMENT_PREFERENCE_KEY] as
    Partial<Stored> | undefined;
  return {
    v: VERSION,
    players: raw?.players && typeof raw.players === "object" ? raw.players : {},
  };
}

/** What is saved for a player, or null. */
export const savedPlacement = (playerId: string): Placement | null =>
  readPlacement(stored().players[playerId]);

let queue: Promise<unknown> = Promise.resolve();
/** Saves one player's placement; null removes it. Says whether it was saved. */
export function savePlacement(
  playerId: string,
  placement: Placement | null,
): Promise<boolean> {
  const turn = queue.then(async () => {
    try {
      if (!(await refreshCurrentUser())) return false;
      const { v, players } = stored();
      const { [playerId]: _old, ...others } = players;
      return await setUserPreference(
        PLACEMENT_PREFERENCE_KEY,
        {
          v,
          players: placement ? { ...others, [playerId]: placement } : others,
        },
        { suppressGlobalError: true },
      );
    } catch {
      return false;
    }
  });
  queue = turn;
  return turn;
}

/** The lowest frequency a player's speaker plays usefully, Hz: from the speaker chosen in the
 *  guide, else from the model the player reports. Null when nobody knows. For the EQ, which
 *  should not lift the bass below it. */
export function speakerLowestHz(playerId: string): number | null {
  const saved = savedPlacement(playerId);
  if (saved) return resolveSpeaker(saved.speaker)?.lowestHz ?? null;
  const info = api.players[playerId]?.device_info;
  return (
    matchModel(info?.model, info?.manufacturer)?.sound.lowestUsefulHz ?? null
  );
}

/** The room drawn for a player, for a page that only shows it (PlanView.vue). */
export function savedRoomPlan(playerId: string) {
  const saved = savedPlacement(playerId);
  return saved && toRoomPlan(saved);
}
