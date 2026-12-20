<template>
  <section class="flex min-w-0 flex-col gap-4 rounded-lg border bg-card p-4">
    <div class="flex flex-col gap-1">
      <h2 class="m-0 flex items-center gap-2 text-lg font-bold">
        <Sparkles class="size-5 text-primary" />
        {{ $t("equalizer.house.wrapped.title") }}
      </h2>
      <p class="m-0 max-w-prose text-sm text-muted-foreground">
        {{ $t("equalizer.house.wrapped.help") }}
      </p>
    </div>

    <div class="flex flex-wrap items-end gap-3">
      <StatisticsPeriodSelect v-model="period" />
      <StatisticsUserSelect
        v-if="canSelectUsers && allUsers.length > 1"
        v-model="users"
        :users="allUsers"
      />
      <label
        v-if="own && roomChoices.length"
        class="flex min-w-0 items-center gap-2 text-sm font-medium"
      >
        {{ $t("equalizer.house.wrapped.room") }}
        <NativeSelect
          :model-value="room"
          class="h-9 w-full min-w-40"
          @update:model-value="room = String($event ?? '')"
        >
          <NativeSelectOption value="">
            {{ $t("equalizer.house.wrapped.all_rooms") }}
          </NativeSelectOption>
          <NativeSelectOption
            v-for="r in roomChoices"
            :key="r.queueId"
            :value="r.queueId"
          >
            {{ roomName(r.queueId) }}
          </NativeSelectOption>
        </NativeSelect>
      </label>
    </div>

    <div v-if="loading && !data" class="flex items-center gap-2">
      <Spinner class="size-5" />
      <span class="text-sm text-muted-foreground">{{
        $t("equalizer.house.wrapped.loading")
      }}</span>
    </div>
    <p v-else-if="failed" class="m-0 flex flex-wrap items-center gap-2 text-sm">
      {{ $t("equalizer.house.wrapped.failed") }}
      <Button size="sm" variant="outline" @click="reload()">
        {{ $t("equalizer.house.wrapped.again") }}
      </Button>
    </p>
    <p
      v-else-if="data && !data.plays"
      class="m-0 text-sm text-muted-foreground"
    >
      {{ $t("equalizer.house.wrapped.nothing") }}
    </p>

    <div
      v-else-if="data"
      class="grid min-w-0 gap-3 sm:grid-cols-2"
      :class="{ 'opacity-60': loading }"
    >
      <!-- one room -->
      <div
        v-if="room"
        class="col-span-full flex flex-col gap-1 rounded-2xl bg-primary p-5 text-primary-foreground"
      >
        <span class="text-sm font-medium opacity-90">{{
          $t("equalizer.house.wrapped.in_room", [roomName(room)])
        }}</span>
        <span class="text-4xl font-black leading-tight">{{
          count(roomCount)
        }}</span>
        <span class="text-sm opacity-90">{{
          $t("equalizer.house.wrapped.room_songs")
        }}</span>
      </div>
      <WrappedList
        v-if="room && roomTop.length"
        class="col-span-full"
        :title="$t('equalizer.house.wrapped.room_top', [roomName(room)])"
        :entries="roomTop"
      />
      <p v-if="room" class="col-span-full m-0 text-xs text-muted-foreground">
        {{ $t("equalizer.house.wrapped.room_note") }}
      </p>

      <template v-if="!room">
        <!-- the big number -->
        <div
          class="col-span-full flex flex-col gap-1 rounded-2xl bg-primary p-5 text-primary-foreground"
        >
          <span class="text-sm font-medium opacity-90">{{
            $t("equalizer.house.wrapped.listened")
          }}</span>
          <span class="text-5xl font-black leading-tight">{{
            count(Math.round(data.minutes.total))
          }}</span>
          <span class="text-sm opacity-90">{{
            $t("equalizer.house.wrapped.minutes_plays", [count(data.plays)])
          }}</span>
        </div>

        <!-- most played song and artist -->
        <button
          v-for="hero in heroes"
          :key="hero.label"
          type="button"
          class="flex min-w-0 cursor-pointer items-center gap-4 rounded-2xl border-0 bg-muted p-4 text-left text-inherit"
          @click="open(hero.entry.item, $event)"
        >
          <span class="block size-22 shrink-0 overflow-hidden rounded">
            <MediaItemThumb :item="hero.entry.item" :size="88" alt="" />
          </span>
          <span class="flex min-w-0 flex-col gap-0.5">
            <span
              class="text-xs font-semibold uppercase tracking-wide text-primary"
              >{{ hero.label }}</span
            >
            <span class="line-clamp-2 text-xl font-bold leading-tight">{{
              hero.entry.item.name
            }}</span>
            <span class="text-sm text-muted-foreground">{{
              $t("equalizer.house.wrapped.plays", [
                count(hero.entry.play_count),
              ])
            }}</span>
          </span>
        </button>

        <WrappedList
          v-if="data.tracks.length"
          :title="$t('equalizer.house.wrapped.top_tracks')"
          :entries="top(data.tracks)"
        />
        <WrappedList
          v-if="data.artists.length"
          :title="$t('equalizer.house.wrapped.top_artists')"
          :entries="top(data.artists)"
        />
        <WrappedList
          v-if="data.albums.length"
          :title="$t('equalizer.house.wrapped.top_albums')"
          :entries="top(data.albums)"
        />

        <!-- when -->
        <div class="flex min-w-0 flex-col gap-3 rounded-2xl bg-muted p-4">
          <h3 class="m-0 text-sm font-semibold uppercase tracking-wide">
            {{ $t("equalizer.house.wrapped.when") }}
          </h3>
          <dl class="m-0 grid grid-cols-2 gap-3">
            <div v-if="data.rhythm.weekday !== null">
              <dt class="text-xs text-muted-foreground">
                {{ $t("equalizer.house.wrapped.busiest_weekday") }}
              </dt>
              <dd class="m-0 text-xl font-bold first-letter:uppercase">
                {{ weekdays[data.rhythm.weekday] }}
              </dd>
            </div>
            <div v-if="data.rhythm.hour !== null">
              <dt class="text-xs text-muted-foreground">
                {{ $t("equalizer.house.wrapped.busiest_hour") }}
              </dt>
              <dd class="m-0 text-xl font-bold">
                {{ formatHour(data.rhythm.hour, locale) }}
              </dd>
            </div>
            <div v-if="data.busiestDay" class="col-span-2">
              <dt class="text-xs text-muted-foreground">
                {{ $t("equalizer.house.wrapped.busiest_day") }}
              </dt>
              <dd class="m-0 text-xl font-bold">
                {{ dayLabel(data.busiestDay.timestamp) }}
                <span class="text-sm font-normal text-muted-foreground">{{
                  $t("equalizer.house.wrapped.plays", [
                    count(data.busiestDay.value),
                  ])
                }}</span>
              </dd>
            </div>
          </dl>
        </div>

        <!-- the signed-in user's own: first song and top room -->
        <div
          v-if="data.own && (data.own.first || data.own.room)"
          class="flex min-w-0 flex-col gap-3 rounded-2xl bg-muted p-4"
        >
          <button
            v-if="data.own.first"
            type="button"
            class="flex min-w-0 cursor-pointer items-center gap-3 border-0 bg-transparent p-0 text-left text-inherit"
            @click="open(data.own.first, $event)"
          >
            <span class="block size-14 shrink-0 overflow-hidden rounded">
              <MediaItemThumb :item="data.own.first" :size="56" alt="" />
            </span>
            <span class="flex min-w-0 flex-col">
              <span class="text-xs text-muted-foreground">{{
                $t("equalizer.house.wrapped.first")
              }}</span>
              <span class="truncate text-lg font-bold">{{
                data.own.first.name
              }}</span>
            </span>
          </button>
          <div v-if="data.own.room" class="flex flex-col">
            <span class="text-xs text-muted-foreground">{{
              $t("equalizer.house.wrapped.top_room")
            }}</span>
            <span class="text-lg font-bold">{{
              roomName(data.own.room.queueId)
            }}</span>
            <span class="text-xs text-muted-foreground">{{
              $t("equalizer.house.wrapped.top_room_songs", [
                count(data.own.room.songs),
              ])
            }}</span>
          </div>
        </div>

        <!-- fun facts -->
        <div
          v-if="data.facts.length"
          class="col-span-full flex min-w-0 flex-col gap-2 rounded-2xl bg-muted p-4"
        >
          <h3 class="m-0 text-sm font-semibold uppercase tracking-wide">
            {{ $t("equalizer.house.wrapped.fun") }}
          </h3>
          <ul class="m-0 flex list-none flex-col gap-2 p-0">
            <li
              v-for="f in data.facts"
              :key="f.key"
              class="flex gap-2 text-base"
            >
              <Sparkles class="mt-1 size-4 shrink-0 text-primary" />
              {{
                $t(
                  `equalizer.house.wrapped.facts.${f.key}`,
                  f.args.map((a) => (typeof a === "number" ? count(a) : a)),
                )
              }}
            </li>
          </ul>
        </div>
      </template>
    </div>

    <RouterLink
      :to="statisticsLink"
      class="self-start text-sm font-medium text-primary underline-offset-4 hover:underline"
    >
      {{ $t("equalizer.house.wrapped.more") }}
    </RouterLink>
  </section>
</template>

<script setup lang="ts">
// "Wrapped": the chosen period's music in big cards, for the signed-in user or (with leave to
// see other users' statistics) others too, and for one room. Built on Music Assistant's own
// statistics; the full page is upstream's statistics view. Claude AI, 2026-12-20.
import MediaItemThumb from "@/components/MediaItemThumb.vue";
import StatisticsPeriodSelect from "@/components/statistics/StatisticsPeriodSelect.vue";
import StatisticsUserSelect from "@/components/statistics/StatisticsUserSelect.vue";
import { Button } from "@/components/ui/button";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import { Spinner } from "@/components/ui/spinner";
import { useCanonicalLocale } from "@/composables/useCanonicalLocale";
import { useStatisticsUsers } from "@/composables/useStatistics";
import { handleMediaItemClick } from "@/helpers/media_item_actions";
import {
  formatCount,
  formatHour,
  weekdayNames,
} from "@/helpers/statistics_format";
import { formatBucketLabel } from "@/helpers/statistics_time_series";
import {
  Scope,
  type ItemMapping,
  type StatisticsPeriod,
  type StatisticsTopItemResult,
  type StatisticsUsers,
} from "@/plugins/api/interfaces";
import { authManager } from "@/plugins/auth";
import { $t } from "@/plugins/i18n";
import { Sparkles } from "@lucide/vue";
import { computed, ref, watch } from "vue";
import { roomName } from "../history/names";
import { isOwn, useWrapped } from "./useWrapped";
import WrappedList from "./WrappedList.vue";

const period = ref<StatisticsPeriod>("month");
const users = ref<StatisticsUsers>({});
const room = ref("");

const canSelectUsers = computed(() =>
  authManager.hasScope(Scope.USERS_IMPERSONATE),
);
const { users: allUsers } = useStatisticsUsers(canSelectUsers);
const own = computed(() => isOwn(users.value));
// a room is only known in the signed-in user's own statistics
watch(own, (mine) => {
  if (!mine) room.value = "";
});

const { data, loading, failed, roomTop, roomCount, reload } = useWrapped(
  period,
  users,
  room,
);

const roomChoices = computed(() =>
  (data.value?.own?.rooms ?? [])
    .filter((r) => r.items.length)
    .sort((a, b) => roomName(a.queueId).localeCompare(roomName(b.queueId))),
);

const locale = useCanonicalLocale();
const count = (n: number) => formatCount(n, locale.value);
const weekdays = computed(() => weekdayNames(locale.value, "long"));
// the server writes a day as "2026-12-19"; anything else is read as a date
const dayLabel = (timestamp: string) => {
  const label = formatBucketLabel(timestamp, locale.value);
  if (label !== timestamp) return label;
  const d = new Date(timestamp);
  return Number.isNaN(d.getTime())
    ? timestamp
    : d.toLocaleDateString(locale.value, { day: "numeric", month: "long" });
};
const top = (list: StatisticsTopItemResult[]) =>
  list.slice(0, 5).map((t) => ({ item: t.item, plays: t.play_count }));

const heroes = computed(() => {
  const d = data.value;
  if (!d) return [];
  return [
    d.tracks[0] && {
      label: $t("equalizer.house.wrapped.most_replayed"),
      entry: d.tracks[0],
    },
    d.artists[0] && {
      label: $t("equalizer.house.wrapped.top_artist"),
      entry: d.artists[0],
    },
  ].filter((h): h is { label: string; entry: StatisticsTopItemResult } => !!h);
});

const open = (item: ItemMapping, e: MouseEvent) =>
  void handleMediaItemClick(item, e.clientX, e.clientY);

const statisticsLink = computed(() => ({
  name: "statistics",
  query: {
    period: period.value,
    ...(users.value.all_users ? { all_users: "true" } : {}),
    ...(users.value.users?.length
      ? { users: users.value.users.join(",") }
      : {}),
  },
}));
</script>
