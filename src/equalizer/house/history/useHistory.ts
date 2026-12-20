// The history page's state: the filters, the plays loaded so far with their times and rooms,
// the artists found for them, and loading more. Claude AI, 2026-12-20.
import type { ItemMapping, MediaItemType } from "@/plugins/api/interfaces";
import { $t } from "@/plugins/i18n";
import { computed, reactive, ref, shallowRef, watch } from "vue";
import { toast } from "vue-sonner";
import {
  countAfter,
  fullItem,
  historyPage,
  PAGE,
  queueIds,
  roomItems,
} from "./source";
import {
  countAll,
  groupByDay,
  itemKey,
  locateTimes,
  lowerBound,
  matches,
  nameKey,
  periodRange,
  roomIndex,
  STEP,
  withRooms,
  type HistoryDay,
  type Period,
  type PeriodKind,
  type RoomIndex,
} from "./timeline";

/** While a filter or a search hides most of it, at most this many plays are loaded by themselves. */
export const AUTO_CAP = 1000;
/** Loading goes on by itself until this many rows show. */
const ENOUGH = 15;

export function artistNames(full: MediaItemType | null | undefined): string[] {
  const artists = (full as { artists?: { name: string }[] } | null)?.artists;
  return artists?.map((a) => a.name) ?? [];
}

export function useHistory() {
  const filters = reactive({
    period: "evening" as PeriodKind,
    from: "",
    to: "",
    room: "",
    search: "",
  });

  const plays = shallowRef<{ item: ItemMapping; time: number }[]>([]);
  const rooms = shallowRef<RoomIndex>({ byKey: new Map(), byName: new Map() });
  const full = reactive(new Map<string, MediaItemType | null>());
  const loading = ref(false);
  const done = ref(false);
  const failed = ref(false);

  let period: Period = { from: null, to: null };
  let offset = 0;
  let lastTime: number | null = null;
  let run = 0;

  async function start() {
    const mine = ++run;
    plays.value = [];
    rooms.value = { byKey: new Map(), byName: new Map() };
    done.value = false;
    failed.value = false;
    lastTime = null;
    period = periodRange(filters.period, new Date(), filters);
    loading.value = true;
    try {
      const [skip, lists, later] = await Promise.all([
        period.to !== null ? countAll(countAfter, period.to) : 0,
        Promise.all(
          queueIds().map(async (queueId) => ({
            queueId,
            items: await roomItems(queueId, period.from).catch(() => []),
          })),
        ),
        period.to !== null ? roomItems(null, period.to) : [],
      ]);
      if (mine !== run) return;
      offset = skip;
      rooms.value = roomIndex(
        lists,
        new Set(later.flatMap((i) => [itemKey(i), nameKey(i)])),
      );
    } catch (e) {
      if (mine === run) fail(e);
      return;
    } finally {
      if (mine === run) loading.value = false;
    }
    await more();
  }

  function fail(e: unknown) {
    failed.value = true;
    toast.error(
      $t("equalizer.house.history.load_failed", [
        e instanceof Error ? e.message : String(e),
      ]),
    );
  }

  async function more() {
    if (loading.value || done.value || failed.value) return;
    const mine = run;
    loading.value = true;
    try {
      const page = await historyPage(offset, PAGE, period.from);
      if (mine !== run) return;
      const n = page.length;
      if (n) {
        const high =
          lastTime !== null
            ? lastTime + STEP
            : (period.to ?? Math.floor(Date.now() / 1000) + STEP);
        const low =
          period.from ?? (await lowerBound(countAfter, offset, n, high));
        const times = await locateTimes(countAfter, offset, n, low, high);
        if (mine !== run) return;
        plays.value = [
          ...plays.value,
          ...page.map((item, i) => ({ item, time: times[i] })),
        ];
        lastTime = times[n - 1];
        offset += n;
        for (const item of page) void resolve(item);
      }
      done.value = n < PAGE;
    } catch (e) {
      if (mine === run) fail(e);
    } finally {
      if (mine === run) loading.value = false;
    }
  }

  async function resolve(item: ItemMapping) {
    const key = itemKey(item);
    if (full.has(key)) return;
    full.set(key, await fullItem(item));
  }

  const located = computed(() => withRooms(plays.value, rooms.value));

  const days = computed<HistoryDay<ItemMapping>[]>(() => {
    const shown = located.value.filter(
      (p) =>
        (!filters.room || p.room === filters.room) &&
        matches(
          filters.search,
          p.item.name,
          artistNames(full.get(itemKey(p.item))),
        ),
    );
    return groupByDay(shown);
  });
  const rowCount = computed(() =>
    days.value.reduce((n, d) => n + d.rows.length, 0),
  );

  /** The rooms that played something in the period, for the room filter. */
  const roomIds = computed(() => [
    ...new Set([...rooms.value.byKey.values(), ...rooms.value.byName.values()]),
  ]);

  const narrowed = computed(() => !!filters.room || !!filters.search.trim());
  /** A filter hides plays and the cap was reached: there may be more further back. */
  const capped = computed(
    () => narrowed.value && !done.value && plays.value.length >= AUTO_CAP,
  );

  // with a room or a search, keep loading by itself until enough shows
  watch([rowCount, loading, narrowed], () => {
    if (
      narrowed.value &&
      !loading.value &&
      !done.value &&
      !failed.value &&
      rowCount.value < ENOUGH &&
      plays.value.length < AUTO_CAP
    )
      void more();
  });

  watch(
    () => [filters.period, filters.from, filters.to],
    () => void start(),
    { immediate: true },
  );

  return {
    filters,
    days,
    rowCount,
    roomIds,
    full,
    loading,
    done,
    failed,
    capped,
    narrowed,
    loaded: computed(() => plays.value.length),
    more,
    refresh: () => void start(),
  };
}
