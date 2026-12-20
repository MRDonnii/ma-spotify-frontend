// The rooms' measurements and versions, in a user preference of their own: they are the same
// on every device the user signs in on, and an older app that rewrites the "equalizer"
// preference cannot lose them. Claude AI, 2026-12-20.
import {
  refreshCurrentUser,
  setUserPreference,
} from "@/composables/userPreferences";
import { $t } from "@/plugins/i18n";
import { store } from "@/plugins/store";
import { ref, watch } from "vue";
import { toast } from "vue-sonner";
import { EQ_PREFERENCE_KEY } from "../useEqualizer";
import {
  emptyRoom,
  fromNewerApp,
  packRooms,
  readRooms,
  type Room,
  type RoomsState,
} from "./roomData";

export const ROOMS_PREFERENCE_KEY = "equalizer_rooms";
const ATTEMPTS = 3;
const RETRY_MS = 800;

const stored = () => store.currentUser?.preferences?.[ROOMS_PREFERENCE_KEY];
const legacy = () =>
  (
    store.currentUser?.preferences?.[EQ_PREFERENCE_KEY] as
      { measurements?: unknown } | undefined
  )?.measurements;
const read = () => readRooms(stored(), legacy());

const state = ref<RoomsState>(read());
// the app keeps the user up to date, so this follows what other devices and pages save
watch([() => store.currentUser?.user_id, stored], () => {
  state.value = read();
});

let queue: Promise<unknown> = Promise.resolve();

/** Changes what is saved. `change` gets what the server has now, not what this page showed, so
 *  two pages or devices never overwrite each other. Says whether it was saved. */
function update(change: (state: RoomsState) => RoomsState): Promise<boolean> {
  const turn = queue.then(async () => {
    for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
      try {
        if (await refreshCurrentUser()) {
          if (fromNewerApp(stored())) {
            toast.error($t("equalizer.save_newer"));
            return false;
          }
          const next = change(read());
          const ok = await setUserPreference(
            ROOMS_PREFERENCE_KEY,
            packRooms(next),
            { suppressGlobalError: true },
          );
          if (ok) {
            state.value = read();
            return true;
          }
        }
      } catch {
        // tried again below
      }
      if (attempt < ATTEMPTS) await new Promise((r) => setTimeout(r, RETRY_MS));
    }
    toast.error($t("equalizer.room.save_failed"));
    return false;
  });
  queue = turn;
  return turn;
}

export function useRooms() {
  const room = (playerId: string): Room =>
    state.value.rooms[playerId] ?? emptyRoom();
  const updateRoom = (playerId: string, change: (room: Room) => Room) =>
    update((s) => ({
      ...s,
      rooms: {
        ...s.rooms,
        [playerId]: change(s.rooms[playerId] ?? emptyRoom()),
      },
    }));
  return { state, room, update, updateRoom };
}
