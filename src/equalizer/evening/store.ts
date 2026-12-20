// Evening mode's settings, in a user preference of their own, so they are the same on every
// device the user signs in on. Claude AI, 2026-12-20.
import {
  refreshCurrentUser,
  setUserPreference,
} from "@/composables/userPreferences";
import { $t } from "@/plugins/i18n";
import { store } from "@/plugins/store";
import { ref, watch } from "vue";
import { toast } from "vue-sonner";
import { readState, type EveningState } from "./state";

export const EVENING_PREFERENCE_KEY = "equalizer_evening";

const stored = () => store.currentUser?.preferences?.[EVENING_PREFERENCE_KEY];
const read = () => readState(stored());

export const eveningState = ref<EveningState>(read());
// the app keeps the user up to date, so this follows what other devices and pages save
watch([() => store.currentUser?.user_id, stored], () => {
  eveningState.value = read();
});

let queue: Promise<unknown> = Promise.resolve();

/** Changes what is saved. `change` gets what the server has now, so two pages or devices never
 *  overwrite each other; null leaves it as it is. Says whether it is saved. */
export function updateEvening(
  change: (state: EveningState) => EveningState | null,
  quiet = false,
): Promise<boolean> {
  const turn = queue.then(async () => {
    let ok = false;
    try {
      if (await refreshCurrentUser()) {
        const next = change(read());
        ok =
          !next ||
          (await setUserPreference(
            EVENING_PREFERENCE_KEY,
            { v: 1, ...next },
            { suppressGlobalError: true },
          ));
        eveningState.value = read();
      }
    } catch {
      ok = false;
    }
    if (!ok && !quiet) toast.error($t("equalizer.evening.save_failed"));
    return ok;
  });
  queue = turn;
  return turn;
}
