// The scenes in a user preference of their own, the same on every device the user signs in on.
// Every change is made to what the server has at that moment, so two pages never overwrite each
// other (like evening/store.ts). Claude AI, 2026-12-20.
import {
  refreshCurrentUser,
  setUserPreference,
} from "@/composables/userPreferences";
import { $t } from "@/plugins/i18n";
import { store } from "@/plugins/store";
import { ref, watch } from "vue";
import { toast } from "vue-sonner";
import {
  fromNewerApp,
  packScenes,
  readScenes,
  SCENES_PREFERENCE_KEY,
  type ScenesState,
} from "./data";

const stored = () => store.currentUser?.preferences?.[SCENES_PREFERENCE_KEY];
const read = () => readScenes(stored());

export const scenesState = ref<ScenesState>(read());
watch([() => store.currentUser?.user_id, stored], () => {
  scenesState.value = read();
});

let queue: Promise<unknown> = Promise.resolve();

/** Changes what is saved; `change` gets what the server has now, null leaves it. Says whether
 *  it was saved, and tells the user when not. */
export function updateScenes(
  change: (state: ScenesState) => ScenesState | null,
): Promise<boolean> {
  const turn = queue.then(async () => {
    let ok = false;
    try {
      if (await refreshCurrentUser()) {
        if (fromNewerApp(stored())) {
          toast.error($t("equalizer.house.scenes.newer"));
          return false;
        }
        const next = change(read());
        ok =
          !next ||
          (await setUserPreference(SCENES_PREFERENCE_KEY, packScenes(next), {
            suppressGlobalError: true,
          }));
        scenesState.value = read();
      }
    } catch {
      ok = false;
    }
    if (!ok) toast.error($t("equalizer.house.scenes.save_failed"));
    return ok;
  });
  queue = turn;
  return turn;
}
