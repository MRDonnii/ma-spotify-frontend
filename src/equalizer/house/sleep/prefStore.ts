// A user preference of the house page kept as reactive state: read fresh, change, write, one
// change at a time, and never over a format from a newer app (like scenes/store.ts). Used by the
// sleep timer and bedtime. Claude AI, 2026-12-20.
import {
  refreshCurrentUser,
  setUserPreference,
} from "@/composables/userPreferences";
import { $t } from "@/plugins/i18n";
import { store } from "@/plugins/store";
import { ref, watch, type Ref } from "vue";
import { toast } from "vue-sonner";

export interface PrefStoreOptions<T> {
  key: string;
  read: (stored: unknown) => T;
  pack: (state: T) => Record<string, unknown>;
  fromNewerApp: (stored: unknown) => boolean;
  /** i18n keys of the messages when it cannot be saved */
  newerText: string;
  failedText: string;
}

export interface PrefStore<T> {
  state: Ref<T>;
  /** whether a newer app saved it in a format this one does not write */
  newer: () => boolean;
  /** Changes what is saved; `change` gets what the server has now, null leaves it. Says whether
   *  it was saved; tells the user when not, unless `quiet`. */
  update: (change: (state: T) => T | null, quiet?: boolean) => Promise<boolean>;
}

export function prefStore<T>(o: PrefStoreOptions<T>): PrefStore<T> {
  const stored = () => store.currentUser?.preferences?.[o.key];
  const read = () => o.read(stored());
  const state = ref(read()) as Ref<T>;
  watch([() => store.currentUser?.user_id, stored], () => {
    state.value = read();
  });

  let queue: Promise<unknown> = Promise.resolve();
  function update(change: (s: T) => T | null, quiet = false) {
    const turn = queue.then(async () => {
      let ok = false;
      try {
        if (await refreshCurrentUser()) {
          if (o.fromNewerApp(stored())) {
            if (!quiet) toast.error($t(o.newerText));
            return false;
          }
          const next = change(read());
          ok =
            !next ||
            (await setUserPreference(o.key, o.pack(next), {
              suppressGlobalError: true,
            }));
          state.value = read();
        }
      } catch {
        ok = false;
      }
      if (!ok && !quiet) toast.error($t(o.failedText));
      return ok;
    });
    queue = turn.catch(() => false);
    return turn;
  }
  return { state, newer: () => o.fromNewerApp(stored()), update };
}
