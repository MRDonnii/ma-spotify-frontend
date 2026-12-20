<template>
  <section class="flex min-w-0 flex-col gap-4 rounded-lg border bg-card p-4">
    <div class="flex flex-col gap-1">
      <h2 class="m-0 flex items-center gap-2 text-lg font-bold">
        <History class="size-5 text-primary" />
        {{ $t("equalizer.house.history.title") }}
      </h2>
      <p class="m-0 max-w-prose text-sm text-muted-foreground">
        {{ $t("equalizer.house.history.help") }}
      </p>
    </div>

    <div
      class="flex flex-wrap gap-2"
      role="group"
      :aria-label="$t('equalizer.house.history.period')"
    >
      <Button
        v-for="p in PERIODS"
        :key="p"
        size="sm"
        class="h-9"
        :variant="filters.period === p ? 'default' : 'outline'"
        :aria-pressed="filters.period === p"
        @click="filters.period = p"
      >
        {{ $t(`equalizer.house.history.periods.${p}`) }}
      </Button>
    </div>
    <div v-if="filters.period === 'custom'" class="flex flex-wrap gap-3">
      <label class="flex flex-col gap-1 text-sm font-medium">
        {{ $t("equalizer.house.history.from") }}
        <Input v-model="filters.from" type="date" class="h-11 text-sm" />
      </label>
      <label class="flex flex-col gap-1 text-sm font-medium">
        {{ $t("equalizer.house.history.to") }}
        <Input v-model="filters.to" type="date" class="h-11 text-sm" />
      </label>
    </div>

    <div class="grid gap-3 sm:grid-cols-2">
      <label class="flex min-w-0 flex-col gap-1 text-sm font-medium">
        {{ $t("equalizer.house.history.room") }}
        <NativeSelect
          :model-value="filters.room"
          class="h-11 w-full"
          @update:model-value="filters.room = String($event ?? '')"
        >
          <NativeSelectOption value="">
            {{ $t("equalizer.house.history.all_rooms") }}
          </NativeSelectOption>
          <NativeSelectOption v-for="id in roomList" :key="id" :value="id">
            {{ roomName(id) }}
          </NativeSelectOption>
        </NativeSelect>
      </label>
      <label class="flex min-w-0 flex-col gap-1 text-sm font-medium">
        {{ $t("equalizer.house.history.search") }}
        <Input
          v-model="filters.search"
          type="search"
          class="h-11 text-sm"
          :placeholder="$t('equalizer.house.history.search_hint')"
        />
      </label>
    </div>
    <p v-if="filters.room" class="m-0 text-xs text-muted-foreground">
      {{ $t("equalizer.house.history.room_note") }}
    </p>

    <p
      v-if="!loading && !rowCount && !failed"
      class="m-0 text-sm text-muted-foreground"
    >
      {{
        narrowed
          ? $t("equalizer.house.history.nothing_found")
          : $t("equalizer.house.history.nothing")
      }}
    </p>
    <p v-if="failed" class="m-0 flex flex-wrap items-center gap-2 text-sm">
      {{ $t("equalizer.house.history.failed") }}
      <Button size="sm" variant="outline" @click="refresh()">
        {{ $t("equalizer.house.history.again") }}
      </Button>
    </p>

    <div v-for="d in days" :key="d.day" class="flex min-w-0 flex-col">
      <h3
        class="sticky top-0 z-10 m-0 bg-card py-1 text-sm font-semibold first-letter:uppercase"
      >
        {{ dayTitle(d.day) }}
      </h3>
      <ul class="m-0 flex list-none flex-col divide-y p-0">
        <HistoryRow
          v-for="row in d.rows"
          :key="`${row.item.media_type}:${row.item.provider}:${row.item.item_id}:${row.time}`"
          :row="row"
          :full="full.get(itemKey(row.item))"
        />
      </ul>
    </div>

    <div ref="end" class="flex min-h-11 items-center justify-center gap-2">
      <template v-if="loading">
        <Spinner class="size-5" />
        <span class="text-sm text-muted-foreground">{{
          $t("equalizer.house.history.loading")
        }}</span>
      </template>
      <p
        v-else-if="capped"
        class="m-0 text-center text-sm text-muted-foreground"
      >
        {{ $t("equalizer.house.history.capped", [loaded]) }}
        <Button size="sm" variant="outline" class="ml-2" @click="more()">
          {{ $t("equalizer.house.history.load_more") }}
        </Button>
      </p>
      <p
        v-else-if="done && loaded"
        class="m-0 text-center text-sm text-muted-foreground"
      >
        {{ $t("equalizer.house.history.end") }}
      </p>
    </div>
  </section>
</template>

<script setup lang="ts">
// What has played: the signed-in user's plays, newest first, by day, with the room, filters and
// a search. More is loaded when the end of the list comes into view. Claude AI, 2026-12-20.
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import { Spinner } from "@/components/ui/spinner";
import { History } from "@lucide/vue";
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import HistoryRow from "./HistoryRow.vue";
import { dayTitle, roomName } from "./names";
import { itemKey, type PeriodKind } from "./timeline";
import { useHistory } from "./useHistory";

const PERIODS: PeriodKind[] = ["evening", "today", "week", "all", "custom"];

const {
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
  loaded,
  more,
  refresh,
} = useHistory();

const roomList = computed(() =>
  [
    ...new Set([...roomIds.value, ...(filters.room ? [filters.room] : [])]),
  ].sort((a, b) => roomName(a).localeCompare(roomName(b))),
);

const end = ref<HTMLElement | null>(null);
const inView = ref(false);
let observer: IntersectionObserver | null = null;
// the end stays in view after a short page, so it goes on until the list is long enough
watch([inView, loading], () => {
  if (inView.value && !loading.value && !done.value && !capped.value)
    void more();
});
onMounted(() => {
  observer = new IntersectionObserver(
    (entries) => (inView.value = entries.some((e) => e.isIntersecting)),
    { rootMargin: "400px" },
  );
  if (end.value) observer.observe(end.value);
});
onBeforeUnmount(() => observer?.disconnect());
</script>
