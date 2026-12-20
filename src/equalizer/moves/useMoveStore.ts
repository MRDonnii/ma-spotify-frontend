// The tries of every speaker, in a user preference of their own, so that the phone that
// measures and the computer that shows it have the same. Claude AI, 2026-12-20.
import {
  refreshCurrentUser,
  setUserPreference,
} from "@/composables/userPreferences";
import { $t } from "@/plugins/i18n";
import { store } from "@/plugins/store";
import { ref, watch } from "vue";
import { toast } from "vue-sonner";
import {
  noMoves,
  packMoves,
  readMoves,
  usedPlace,
  type AllMoves,
  type Moves,
} from "./tries";

export const MOVES_PREFERENCE_KEY = "equalizer_moves";

type Change = (all: AllMoves) => AllMoves;

const stored = () => store.currentUser?.preferences?.[MOVES_PREFERENCE_KEY];
/** changes the server does not have yet: on their way, or left from a save that failed */
let waiting: Change[] = [];
const present = () =>
  waiting.reduce((all, change) => change(all), readMoves(stored()));
const state = ref<AllMoves>(present());
watch(stored, () => {
  state.value = present();
});
watch(
  () => store.currentUser?.user_id,
  () => {
    waiting = [];
    state.value = present();
  },
);

let queue: Promise<unknown> = Promise.resolve();

/** Changes one speaker's tries: at once on this page, and in what the server has now. What
 *  could not be saved stays on the page and goes along with the next change. */
function update(
  playerId: string,
  change: (moves: Moves) => Moves,
): Promise<boolean> {
  waiting.push((all) => ({
    ...all,
    [playerId]: change(all[playerId] ?? noMoves()),
  }));
  state.value = present();
  const turn = queue.then(async () => {
    if (!waiting.length) return true;
    try {
      if (await refreshCurrentUser()) {
        const included = [...waiting];
        const saved = await setUserPreference(
          MOVES_PREFERENCE_KEY,
          packMoves(present()),
          { suppressGlobalError: true },
        );
        if (saved) {
          waiting = waiting.filter((c) => !included.includes(c));
          state.value = present();
          return true;
        }
      }
    } catch {
      // told below
    }
    toast.error($t("equalizer.moves.save_failed"));
    return false;
  });
  queue = turn;
  return turn;
}

/** The speaker went to another room: its tries say nothing about the new one. */
export async function leaveRoom(playerId: string): Promise<void> {
  if (state.value[playerId]?.tries.length)
    await update(playerId, (m) => ({ ...m, elsewhere: true }));
}

/** The speaker plays an EQ made in this place: later ones are held against it. */
export const placeUsed = (playerId: string, place: string) =>
  update(playerId, (m) => (m.tries.length ? usedPlace(m, place) : m));

export const useMoveStore = () => ({
  moves: (playerId: string): Moves => state.value[playerId] ?? noMoves(),
  update,
});
