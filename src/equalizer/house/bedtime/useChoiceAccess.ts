// Which choices of a bedtime setup cannot play for the user it plays as, for a small warning in
// the editor and on the card. The item's sources are read once per uri (as the signed-in user);
// the user's own sources come from Music Assistant's users, which only an administrator may
// read: without them no warning is shown. Claude AI, 2026-12-21.
import { api } from "@/plugins/api";
import type { MediaType } from "@/plugins/api/interfaces";
import { $t } from "@/plugins/i18n";
import { store } from "@/plugins/store";
import { reactive } from "vue";
import {
  canPlayFor,
  domainFromId,
  sourcesOf,
  type Access,
  type AccessRules,
  type Source,
} from "./access";
import type { Bedtime } from "./data";
import { playAsNow, usePlayAsUsers } from "./usePlayAs";

/** the sources of an item by uri; null when it could not be read */
const known = reactive(new Map<string, Source[] | null>());
const asked = new Set<string>();

function load(uri: string) {
  if (asked.has(uri)) return;
  asked.add(uri);
  api
    .getItemByUri(uri)
    .then((item) =>
      known.set(
        uri,
        "provider_mappings" in item ? sourcesOf(item.provider_mappings) : null,
      ),
    )
    // an item that cannot be read gives no warning rather than a wrong one
    .catch(() => known.set(uri, null));
}

export function accessRules(): AccessRules {
  const providers = Object.values(api.providers);
  return {
    streaming: new Set(
      providers.filter((p) => p.is_streaming_provider).map((p) => p.domain),
    ),
    domainOf: (id) => api.providers[id]?.domain ?? domainFromId(id),
  };
}

export interface Playable {
  uri: string;
  mediaType: MediaType;
}

export function useChoiceAccess() {
  const { userOf, nameOf } = usePlayAsUsers();

  /** the sources a user may use; null when not known */
  function filterOf(user: string | null): string[] | null {
    const self = store.currentUser;
    if (!user || user === self?.user_id) return self?.provider_filter ?? null;
    return userOf(user)?.provider_filter ?? null;
  }

  /** who the setup plays as when the signed-in user starts it */
  const playsAs = (b: Bedtime) =>
    playAsNow(b).user ?? store.currentUser?.user_id ?? null;

  /** whether an item can play for a user, its sources given or read by its uri */
  function accessFor(
    user: string | null,
    item: Playable,
    sources?: Source[],
  ): Access {
    const filter = filterOf(user);
    if (!filter) return "unknown";
    if (!filter.length) return "yes";
    if (!sources) load(item.uri);
    return canPlayFor(
      sources ?? known.get(item.uri) ?? null,
      item.mediaType,
      filter,
      accessRules(),
    );
  }

  const access = (b: Bedtime, c: Playable) => accessFor(playsAs(b), c);
  /** the setup's choices that cannot play for the user it plays as */
  const blocked = (b: Bedtime) =>
    b.choices.filter((c) => access(b, c) === "no");
  const userName = (user: string | null) =>
    nameOf(user) ?? $t("equalizer.house.bedtime.play_as_other");
  const playsAsName = (b: Bedtime) => userName(playsAs(b));

  return { access, accessFor, blocked, userName, playsAsName };
}
