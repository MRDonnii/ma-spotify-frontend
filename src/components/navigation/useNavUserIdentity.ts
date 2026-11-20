import { store } from "@/plugins/store";
import { computed } from "vue";

/** Name, username, initial and avatar of the signed-in user, for the user menu. */
export function useNavUserIdentity() {
  const displayName = computed(
    () => store.currentUser?.display_name || store.currentUser?.username || "",
  );
  const username = computed(() => store.currentUser?.username || "");
  const initial = computed(() =>
    displayName.value ? displayName.value[0].toUpperCase() : "U",
  );
  const avatarUrl = computed(() => store.currentUser?.avatar_url || "");
  return { displayName, username, initial, avatarUrl };
}
