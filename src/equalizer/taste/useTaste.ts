// "My taste": one per user, kept on the server, so it is there on every device. It is only
// ever used where the user puts it. Claude AI, 2026-12-20.
import {
  refreshCurrentUser,
  setUserPreference,
} from "@/composables/userPreferences";
import { store } from "@/plugins/store";
import { computed } from "vue";
import type { EqTaste } from "../model";
import { cleanTaste } from "./curve";

export const TASTE_PREFERENCE_KEY = "equalizer_taste";

export interface SavedTaste {
  taste: EqTaste;
  date: string;
}

export function readTaste(raw: unknown): SavedTaste | null {
  if (!raw || typeof raw !== "object") return null;
  const { taste, date } = raw as { taste?: unknown; date?: unknown };
  const clean = cleanTaste(taste);
  return clean
    ? { taste: clean, date: typeof date === "string" ? date : "" }
    : null;
}

const saved = computed(() =>
  readTaste(store.currentUser?.preferences?.[TASTE_PREFERENCE_KEY]),
);

async function keep(value: SavedTaste | null): Promise<boolean> {
  try {
    // what another device saved meanwhile is kept
    if (!(await refreshCurrentUser())) return false;
    return await setUserPreference(TASTE_PREFERENCE_KEY, value, {
      suppressGlobalError: true,
    });
  } catch {
    return false;
  }
}

export function useTaste() {
  return {
    saved,
    save: (taste: EqTaste) => keep({ taste, date: new Date().toISOString() }),
    forget: () => keep(null),
  };
}
