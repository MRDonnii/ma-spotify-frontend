// Story suggestions for one bedtime setup: search on request and by itself at most once a week,
// decline, preview in the active room and add to one of Music Assistant's own playlists. What
// was shown and declined is kept in the setup, so it does not come again. Claude AI, 2026-12-21.
import { api } from "@/plugins/api";
import { $t } from "@/plugins/i18n";
import { store } from "@/plugins/store";
import { computed, ref, watch, type Ref } from "vue";
import { toast } from "vue-sonner";
import {
  emptySuggest,
  type Bedtime,
  type Suggestion,
  type SuggestState,
} from "./data";
import { streamingAccounts } from "./playas";
import { bedtimeStore } from "./store";
import { afterSearch, dueForRefresh, knownKeys, without } from "./suggest";
import {
  addableLists,
  addToList,
  findSuggestions,
  keysInPlaylists,
  preview,
  setupPlaylists,
  type ListTarget,
  type SearchAs,
} from "./suggestApi";
import { playAsNow, usePlayAsUsers } from "./usePlayAs";

const message = (err: unknown) => (err as Error)?.message ?? String(err);

export function useSuggestions(setup: Ref<Bedtime | null>) {
  const loading = ref(false);
  const busy = ref<string | null>(null);
  const lists = ref<ListTarget[]>([]);
  const state = computed<SuggestState>(
    () => setup.value?.suggest ?? emptySuggest(),
  );
  const how = computed(() => (setup.value ? playAsNow(setup.value) : null));
  const { userOf, nameOf } = usePlayAsUsers();
  const visible = () => store.currentUser?.provider_filter ?? [];

  /** for the user it plays as, on their own streaming accounts where they are known */
  function searchAs(): SearchAs {
    const user = how.value?.user ?? null;
    const who = user ? userOf(user) : (store.currentUser ?? undefined);
    const domains = new Set(
      Object.values(api.providers)
        .filter((p) => p.is_streaming_provider)
        .map((p) => p.domain),
    );
    const providers = streamingAccounts(who, domains);
    return { user, providers: providers.length ? providers : undefined };
  }

  const target = computed(() => {
    const saved = state.value.target;
    return (
      lists.value.find((l) => l.uri === saved)?.uri ??
      lists.value[0]?.uri ??
      null
    );
  });
  const targetName = (uri: string) =>
    lists.value.find((l) => l.uri === uri)?.name ?? uri;

  const change = (id: string, f: (s: SuggestState) => SuggestState) =>
    bedtimeStore.update(
      (st) => ({
        ...st,
        setups: st.setups.map((x) =>
          x.id === id ? { ...x, suggest: f(x.suggest) } : x,
        ),
      }),
      true,
    );

  async function loadLists() {
    const b = setup.value;
    if (!b) return;
    try {
      lists.value = await addableLists(setupPlaylists(b));
    } catch (err) {
      lists.value = [];
      toast.error(
        $t("equalizer.house.bedtime.suggest_lists_failed", [message(err)]),
      );
    }
  }

  async function refresh(auto = false) {
    const b = setup.value;
    if (!b || loading.value) return;
    loading.value = true;
    try {
      const inLists = await keysInPlaylists([
        ...setupPlaylists(b),
        ...(target.value ? [target.value] : []),
      ]);
      const found = await findSuggestions({
        age: b.age,
        turn: b.suggest.turn,
        known: knownKeys(b.suggest, inLists),
        as: searchAs(),
      });
      const ok = await change(b.id, (s) => afterSearch(s, found, Date.now()));
      if (!ok) toast.error($t("equalizer.house.bedtime.save_failed"));
      else if (!auto)
        toast.success(
          found.length
            ? $t("equalizer.house.bedtime.suggest_found", [found.length])
            : $t("equalizer.house.bedtime.suggest_none"),
        );
    } catch (err) {
      toast.error($t("equalizer.house.bedtime.suggest_failed", [message(err)]));
    } finally {
      loading.value = false;
    }
  }

  async function setTarget(uri: string) {
    const b = setup.value;
    if (b && !(await change(b.id, (s) => ({ ...s, target: uri }))))
      toast.error($t("equalizer.house.bedtime.save_failed"));
  }

  async function decline(s: Suggestion) {
    const b = setup.value;
    if (!b) return;
    if (await change(b.id, (x) => without(x, s.key, true)))
      toast.success($t("equalizer.house.bedtime.suggest_declined", [s.name]));
    else toast.error($t("equalizer.house.bedtime.save_failed"));
  }

  async function add(s: Suggestion) {
    const b = setup.value;
    const list = target.value;
    if (!b || !list || busy.value) return;
    busy.value = s.key;
    try {
      if (!(await addToList(s, list, visible()))) {
        toast.error($t("equalizer.house.bedtime.suggest_add_hidden", [s.name]));
        return;
      }
      await change(b.id, (x) => without(x, s.key, false));
      toast.success(
        $t("equalizer.house.bedtime.suggest_added", [s.name, targetName(list)]),
      );
    } catch (err) {
      toast.error(
        $t("equalizer.house.bedtime.suggest_add_failed", [
          s.name,
          message(err),
        ]),
      );
    } finally {
      busy.value = null;
    }
  }

  async function listen(s: Suggestion) {
    const room = store.activePlayer?.player_id;
    if (!room) {
      toast.error($t("equalizer.house.bedtime.suggest_no_room"));
      return;
    }
    try {
      await preview(s, room, visible(), how.value?.user ?? null);
      toast.success(
        $t("equalizer.house.bedtime.suggest_playing", [
          s.name,
          store.activePlayer?.name ?? room,
        ]),
      );
    } catch (err) {
      toast.error(
        $t("equalizer.house.bedtime.suggest_play_failed", [message(err)]),
      );
    }
  }

  // by itself at most once a week, and one try per setup while the page is open
  const tried = new Set<string>();
  watch(
    () => setup.value?.id,
    async (id) => {
      if (!id) return;
      await loadLists();
      const b = setup.value;
      if (!b || b.id !== id || tried.has(id)) return;
      tried.add(id);
      if (dueForRefresh(b.suggest.at, Date.now())) await refresh(true);
    },
    { immediate: true },
  );

  return {
    loading,
    busy,
    lists,
    state,
    how,
    target,
    nameOf,
    refresh,
    setTarget,
    decline,
    add,
    listen,
  };
}
