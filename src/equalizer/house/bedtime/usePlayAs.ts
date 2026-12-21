// Who a bedtime setup plays as, for the signed-in user now, and the users to choose from: the
// ones every member may see, and with users.manage also their filters, to warn about a room the
// user may not use. Claude AI, 2026-12-21.
import { api } from "@/plugins/api";
import { Scope, type User, type UserSummary } from "@/plugins/api/interfaces";
import { authManager } from "@/plugins/auth";
import { store } from "@/plugins/store";
import { ref } from "vue";
import { knownUsers } from "../owner";
import type { Bedtime } from "./data";
import { playAs, wantedUser, type PlayAs } from "./playas";
import { bedtimeStore } from "./store";

export const canPlayAsOthers = () =>
  authManager.hasScope(Scope.USERS_IMPERSONATE);

export interface PlayAsNow extends PlayAs {
  /** the user it wants to play as, null for whoever starts it */
  wanted: string | null;
}

/** How the setup plays when the signed-in user starts it now. */
export function playAsNow(b: Bedtime): PlayAsNow {
  const wanted = wantedUser(b, bedtimeStore.state.value.people);
  return {
    wanted,
    ...playAs(wanted, store.currentUser?.user_id ?? null, canPlayAsOthers()),
  };
}

const users = ref<UserSummary[]>([]);
const full = ref<User[]>([]);
let loaded: Promise<void> | null = null;

/** The users to choose from, and the full users when the signed-in user may read them. */
export function usePlayAsUsers() {
  loaded ??= (async () => {
    users.value = await knownUsers();
    if (authManager.hasScope(Scope.USERS_MANAGE))
      full.value = await api.getAllUsers().catch(() => []);
  })();
  const nameOf = (id: string | null) => {
    const u = users.value.find((x) => x.user_id === id);
    return u ? u.display_name || u.username : null;
  };
  const userOf = (id: string | null) =>
    full.value.find((u) => u.user_id === id);
  /** settles when the users (and the full users, where readable) are read */
  const ready = () => loaded ?? Promise.resolve();
  return { users, nameOf, userOf, ready };
}
