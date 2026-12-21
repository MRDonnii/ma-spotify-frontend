// The family's music for the signed-in user: who is shown (chosen, or by default the users
// without admin rights who have a streaming account of their own), their names, colours and
// letters, and everything that is theirs, read once per session as each member and put
// together. "Refresh" reads it again. Claude AI, 2026-12-21.
import { api } from "@/plugins/api";
import { Scope } from "@/plugins/api/interfaces";
import { authManager } from "@/plugins/auth";
import { $t, i18n } from "@/plugins/i18n";
import { store } from "@/plugins/store";
import { computed, reactive, ref, watch } from "vue";
import { bedtimeScore } from "../bedtime/start";
import { bedtimeStore } from "../bedtime/store";
import { canPlayAsOthers } from "../bedtime/usePlayAs";
import { wantedUser } from "../bedtime/playas";
import { knownUsers } from "../owner";
import { listFor, ownedAccounts, readDirectory, type Directory } from "./api";
import {
  colourOf,
  defaultMembers,
  initialOf,
  membersShown,
  possessiveNames,
  type FamilyMember,
} from "./data";
import {
  memberItems,
  mergeItems,
  type BedtimeEntry,
  type MemberListing,
} from "./items";
import { familyStore } from "./store";

type Listing =
  | { state: "loading" }
  | { state: "ready"; listing: MemberListing }
  | { state: "failed"; error: string };

const listings = reactive(new Map<string, Listing>());
const names = ref(new Map<string, string>());
const directory = ref<Directory>({ users: null, configs: null });
const directoryRead = ref(false);
let directoryLoad: Promise<void> | null = null;

function loadDirectory() {
  directoryLoad ??= (async () => {
    const [summaries, dir] = await Promise.all([
      knownUsers().catch(() => []),
      readDirectory(authManager.hasScope(Scope.USERS_MANAGE)),
    ]);
    const map = new Map<string, string>();
    for (const u of [...summaries, ...(dir.users ?? [])])
      map.set(u.user_id, u.display_name || u.username);
    names.value = map;
    directory.value = dir;
    directoryRead.value = true;
  })().catch((err) => {
    directoryLoad = null;
    directoryRead.value = true;
    throw err;
  });
  return directoryLoad;
}

/** The bedtime choices of the signed-in user's setups that play as `member`. */
function bedtimeFor(member: string): Omit<BedtimeEntry, "item">[] {
  const { setups, people } = bedtimeStore.state.value;
  const seen = new Set<string>();
  const out: Omit<BedtimeEntry, "item">[] = [];
  for (const s of setups) {
    if (wantedUser(s, people) !== member) continue;
    for (const c of s.choices) {
      if (seen.has(c.uri)) continue;
      seen.add(c.uri);
      out.push({ uri: c.uri, name: c.name, mediaType: c.mediaType });
    }
  }
  return out;
}

async function loadMember(member: string) {
  listings.set(member, { state: "loading" });
  try {
    const listing = await listFor(member, bedtimeFor(member));
    listings.set(member, { state: "ready", listing });
  } catch (err) {
    listings.set(member, {
      state: "failed",
      error: (err as Error)?.message ?? String(err),
    });
  }
}

export function useFamily() {
  const canPlayAs = computed(() => canPlayAsOthers());

  const ownsStreaming = computed(() => {
    const { configs } = directory.value;
    if (!configs) return null;
    const streaming = new Set(
      Object.values(api.providers)
        .filter((p) => p.is_streaming_provider)
        .map((p) => p.domain),
    );
    return (user: string) =>
      configs.some((c) => c.access?.owner === user && streaming.has(c.domain));
  });
  const defaults = computed(() =>
    defaultMembers(
      directory.value.users,
      ownsStreaming.value,
      store.currentUser?.user_id ?? null,
    ),
  );
  /** whether no members are chosen yet, so the default is shown */
  const usingDefault = computed(() => familyStore.state.value.members === null);
  const members = computed<FamilyMember[]>(() =>
    membersShown(familyStore.state.value, defaults.value),
  );
  const memberIds = computed(() => members.value.map((m) => m.user));
  const owned = computed(() => ownedAccounts(directory.value.configs));

  const nameOf = (user: string) => names.value.get(user) ?? null;
  const indexOf = (user: string) => memberIds.value.indexOf(user);
  const badgeOf = (user: string) => {
    const m = members.value[indexOf(user)];
    return {
      colour: colourOf(m ?? { colour: null }, indexOf(user)),
      initial: initialOf(m ?? { initial: null }, nameOf(user)),
      name: nameOf(user) ?? "?",
    };
  };

  const title = computed(() => {
    const own = familyStore.state.value.title;
    if (own) return own;
    const who = memberIds.value.map((u) => nameOf(u) ?? "?");
    if (!who.length) return $t("equalizer.house.family.title");
    return $t("equalizer.house.family.row_title", [
      possessiveNames(
        who,
        $t("equalizer.house.family.and"),
        String(i18n.global.locale.value ?? "en"),
      ),
    ]);
  });

  const items = computed(() => {
    const liked = $t("equalizer.house.family.liked");
    const lists = memberIds.value.map((u) => {
      const l = listings.get(u);
      if (l?.state !== "ready") return [];
      const mine = owned.value
        ? (owned.value.get(u) ?? new Set<string>())
        : null;
      return memberItems(l.listing, u, mine, (n) => bedtimeScore(n) > 0, liked);
    });
    return mergeItems(lists, memberIds.value);
  });
  const loading = computed(
    () =>
      !directoryRead.value ||
      memberIds.value.some((u) => listings.get(u)?.state === "loading"),
  );
  const failed = computed(() =>
    memberIds.value.flatMap((u) => {
      const l = listings.get(u);
      if (l?.state === "failed") return [{ user: u, error: l.error }];
      const lost = l?.state === "ready" ? l.listing.incomplete : undefined;
      return lost?.length ? [{ user: u, error: lost.join(", ") }] : [];
    }),
  );

  /** Reads what is missing: the users, then each member not read yet this session. */
  async function ensure() {
    if (!canPlayAs.value) return;
    await loadDirectory().catch(() => undefined);
    await Promise.all(
      memberIds.value.filter((u) => !listings.has(u)).map((u) => loadMember(u)),
    );
  }
  /** Reads every member again. */
  async function refresh() {
    for (const u of memberIds.value) listings.delete(u);
    await ensure();
  }
  watch(memberIds, () => void ensure());

  return {
    canPlayAs,
    members,
    defaults,
    usingDefault,
    names,
    directory,
    title,
    items,
    loading,
    failed,
    nameOf,
    badgeOf,
    ensure,
    refresh,
  };
}

/** Forgets what was read, as when another user signs in. */
export function forgetFamily() {
  listings.clear();
  directoryLoad = null;
  directoryRead.value = false;
}
watch(
  () => store.currentUser?.user_id,
  (now, before) => {
    if (before && now !== before) forgetFamily();
  },
);
