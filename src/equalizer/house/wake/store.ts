// The user's wake-ups, in a user preference of their own, so they are the same on every device.
// Home Assistant runs them; this only remembers the settings. Claude AI, 2026-12-20.
import {
  refreshCurrentUser,
  setUserPreference,
} from "@/composables/userPreferences";
import { $t } from "@/plugins/i18n";
import { store } from "@/plugins/store";
import { ref, watch } from "vue";
import { toast } from "vue-sonner";
import { packWake, readWake, WAKE_PREFERENCE_KEY, type Alarm } from "./wake";

const stored = () => store.currentUser?.preferences?.[WAKE_PREFERENCE_KEY];
const read = () => readWake(stored());

export const wakeState = ref(read());
// the app keeps the user up to date, so this follows what other devices save
watch([() => store.currentUser?.user_id, stored], () => {
  wakeState.value = read();
});

let queue: Promise<unknown> = Promise.resolve();

/** Changes the wake-ups. `change` gets what the server has now, so two devices never overwrite
 *  each other; null leaves it as it is. Says whether it is saved. */
export function updateWake(
  change: (alarms: Alarm[]) => Alarm[] | null,
): Promise<boolean> {
  const turn = queue.then(async () => {
    let ok = false;
    let newer = false;
    try {
      if (await refreshCurrentUser()) {
        const now = read();
        newer = now.newer;
        const next = newer ? null : change(now.alarms);
        ok =
          !newer &&
          (!next ||
            (await setUserPreference(WAKE_PREFERENCE_KEY, packWake(next), {
              suppressGlobalError: true,
            })));
        wakeState.value = read();
      }
    } catch {
      ok = false;
    }
    if (!ok)
      toast.error(
        $t(
          newer
            ? "equalizer.house.wake.newer"
            : "equalizer.house.wake.save_failed",
        ),
      );
    return ok;
  });
  queue = turn;
  return turn;
}
