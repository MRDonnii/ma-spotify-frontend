// The names of the people behind what plays, looked up once and kept. Claude AI, 2026-12-20.
import { $t } from "@/plugins/i18n";
import { store } from "@/plugins/store";
import { reactive } from "vue";
import { userName } from "../owner";

const known = reactive<Record<string, string | null>>({});

/** A name to show for a user id: "you" for the signed-in user, "unknown" for nobody. */
export function useNames() {
  const label = (userId: string | null): string => {
    if (!userId) return $t("equalizer.house.who.unknown");
    if (userId === store.currentUser?.user_id)
      return $t("equalizer.house.who.you");
    if (!(userId in known)) {
      known[userId] = null;
      void userName(userId).then((name) => (known[userId] = name));
    }
    return known[userId] ?? $t("equalizer.house.who.unknown");
  };
  /** the name only when it is known, for sentences that need one */
  const nameOf = (userId: string): string | null => {
    label(userId);
    return known[userId] ?? null;
  };
  return { label, nameOf };
}
