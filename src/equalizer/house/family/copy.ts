// The family's music is chosen per user, as all user preferences in Music Assistant. A user who
// may manage users can copy the choice to another user: Music Assistant replaces that user's
// preferences as a whole, so they are read fresh and only equalizer_family changes.
// Claude AI, 2026-12-21.
import { api } from "@/plugins/api";
import { $t } from "@/plugins/i18n";
import {
  FAMILY_PREFERENCE_KEY,
  familyFromNewerApp,
  packFamily,
  readFamily,
  type FamilyState,
} from "./data";

/** The other user's saved preference with the members and title replaced by these, fields this
 *  app does not know kept. */
export function withFamily(
  stored: unknown,
  family: Pick<FamilyState, "members" | "title">,
): Record<string, unknown> {
  return packFamily({
    ...readFamily(stored),
    members: family.members,
    title: family.title,
  });
}

/** Copies the choice to the user; throws with a message to show when it cannot. */
export async function copyFamilyToUser(
  userId: string,
  family: Pick<FamilyState, "members" | "title">,
) {
  const user = (await api.getAllUsers()).find((u) => u.user_id === userId);
  if (!user) throw new Error($t("equalizer.house.family.copy_no_user"));
  const prefs = user.preferences ?? {};
  if (familyFromNewerApp(prefs[FAMILY_PREFERENCE_KEY]))
    throw new Error($t("equalizer.house.family.copy_newer"));
  await api.updateUser(userId, {
    preferences: {
      ...prefs,
      [FAMILY_PREFERENCE_KEY]: withFamily(prefs[FAMILY_PREFERENCE_KEY], family),
    },
  });
}
