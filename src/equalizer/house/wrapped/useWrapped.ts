// Loads what "Wrapped" shows: Music Assistant's statistics for the chosen people and period, and
// for the signed-in user alone also the rooms and the first song of the period, which only their
// own play history has. Claude AI, 2026-12-20.
import { getPlaysOverTimeGranularity } from "@/helpers/statistics_time_series";
import { summarizePlays } from "@/helpers/statistics_time_series";
import { api } from "@/plugins/api";
import {
  MediaType,
  type ItemMapping,
  type StatisticsPeriod,
  type StatisticsTimeSeriesPoint,
  type StatisticsTopItemResult,
  type StatisticsUsers,
} from "@/plugins/api/interfaces";
import { $t } from "@/plugins/i18n";
import { store } from "@/plugins/store";
import { computed, ref, shallowRef, watch, type Ref } from "vue";
import { toast } from "vue-sonner";
import {
  countAfter,
  historyPage,
  queueIds,
  roomItems,
} from "../history/source";
import { countAll } from "../history/timeline";
import {
  facts,
  minutes,
  periodStart,
  rhythm,
  roomSongs,
  topRoom,
  type Fact,
  type Minutes,
  type Rhythm,
} from "./wrapped";

/** The longest list the statistics commands give. */
export const MAX_LIST = 500;
const TOP = 5;

export interface WrappedData {
  tracks: StatisticsTopItemResult[];
  artists: StatisticsTopItemResult[];
  albums: StatisticsTopItemResult[];
  minutes: Minutes;
  rhythm: Rhythm;
  plays: number;
  busiestDay: StatisticsTimeSeriesPoint | undefined;
  facts: Fact[];
  /** only for the signed-in user alone */
  own: {
    first: ItemMapping | null;
    room: { queueId: string; songs: number } | null;
    rooms: { queueId: string; items: ItemMapping[] }[];
  } | null;
}

/** Only the signed-in user's own statistics: the rooms and the first song are theirs only. */
export const isOwn = (users: StatisticsUsers) =>
  !users.all_users &&
  (users.users ?? []).every((u) => u === store.currentUser?.user_id);

export function useWrapped(
  period: Ref<StatisticsPeriod>,
  users: Ref<StatisticsUsers>,
  room: Ref<string>,
) {
  const data = shallowRef<WrappedData | null>(null);
  const loading = ref(false);
  const failed = ref(false);
  let run = 0;

  async function ownPart(p: StatisticsPeriod) {
    const from = periodStart(p, new Date());
    const [rooms, total] = await Promise.all([
      Promise.all(
        queueIds().map(async (queueId) => ({
          queueId,
          items: await roomItems(queueId, from || null).catch(() => []),
        })),
      ),
      countAll(countAfter, from),
    ]);
    const first = total
      ? ((await historyPage(total - 1, 1, from || null))[0] ?? null)
      : null;
    return {
      first,
      rooms,
      room: topRoom(
        rooms.map((r) => ({ queueId: r.queueId, songs: r.items.length })),
      ),
    };
  }

  async function load() {
    const mine = ++run;
    const p = period.value;
    const u = users.value;
    loading.value = true;
    failed.value = false;
    try {
      const [tracks, artists, albums, time, activity, series, own] =
        await Promise.all([
          api.getTopItems(MediaType.TRACK, p, MAX_LIST, u),
          api.getTopItems(MediaType.ARTIST, p, TOP, u),
          api.getTopItems(MediaType.ALBUM, p, TOP, u),
          api.getListeningTime(p, "artist", MAX_LIST, u),
          api.getListeningActivity(p, u),
          api.getPlaysOverTime(p, getPlaysOverTimeGranularity(p), u),
          isOwn(u)
            ? ownPart(p).catch(() => null) // the extras may fail alone
            : Promise.resolve(null),
        ]);
      if (mine !== run) return;
      const m = minutes(time);
      const r = rhythm(activity);
      const summary = summarizePlays(series, p);
      data.value = {
        tracks,
        artists,
        albums,
        minutes: m,
        rhythm: r,
        plays: summary.total,
        busiestDay: summary.busiest,
        facts: facts(m, r, MAX_LIST),
        own,
      };
    } catch (e) {
      if (mine !== run) return;
      failed.value = true;
      toast.error(
        $t("equalizer.house.wrapped.load_failed", [
          e instanceof Error ? e.message : String(e),
        ]),
      );
    } finally {
      if (mine === run) loading.value = false;
    }
  }

  watch([period, users], () => void load(), { immediate: true, deep: true });

  /** The chosen room's songs, most played first; empty without a room or own statistics. */
  const roomTop = computed(() => {
    const d = data.value;
    const list = d?.own?.rooms.find((r) => r.queueId === room.value);
    return d && list ? roomSongs(list.items, d.tracks, TOP) : [];
  });
  const roomCount = computed(
    () =>
      data.value?.own?.rooms.find((r) => r.queueId === room.value)?.items
        .length ?? 0,
  );

  return { data, loading, failed, roomTop, roomCount, reload: load };
}
