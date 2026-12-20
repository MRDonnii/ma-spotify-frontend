// Bedtime setups are per user, as all user preferences in Music Assistant. A user who may manage
// users can copy them to another user: Music Assistant replaces that user's preferences as a
// whole, so they are read fresh and only equalizer_bedtime is changed. Claude AI, 2026-12-20.
import { api } from "@/plugins/api";
import { $t } from "@/plugins/i18n";
import {
  BEDTIME_PREFERENCE_KEY,
  bedtimeFromNewerApp,
  packBedtime,
  readBedtime,
  type Bedtime,
} from "./data";

/** The other user's saved setups with these added, a setup with the same id replaced; the
 *  rooms' people given are added too. */
export function withSetups(
  stored: unknown,
  setups: Bedtime[],
  people: Record<string, string> = {},
): Record<string, unknown> {
  const state = readBedtime(stored);
  const ids = new Set(setups.map((s) => s.id));
  return packBedtime({
    ...state,
    people: { ...state.people, ...people },
    setups: [
      ...state.setups.filter((s) => !ids.has(s.id)),
      ...setups.map((s) => ({ ...s, lastNight: null, last: 0 })),
    ],
  });
}

/** Copies the setups to the user; throws with a message to show when it cannot. */
export async function copyToUser(
  userId: string,
  setups: Bedtime[],
  people: Record<string, string> = {},
) {
  const user = (await api.getAllUsers()).find((u) => u.user_id === userId);
  if (!user) throw new Error($t("equalizer.house.bedtime.copy_no_user"));
  const prefs = user.preferences ?? {};
  if (bedtimeFromNewerApp(prefs[BEDTIME_PREFERENCE_KEY]))
    throw new Error($t("equalizer.house.bedtime.copy_newer"));
  await api.updateUser(userId, {
    preferences: {
      ...prefs,
      [BEDTIME_PREFERENCE_KEY]: withSetups(
        prefs[BEDTIME_PREFERENCE_KEY],
        setups,
        people,
      ),
    },
  });
}
