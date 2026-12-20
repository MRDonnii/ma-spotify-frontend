<template>
  <div class="flex min-w-0 flex-col gap-2 rounded-2xl bg-muted p-4">
    <h3 class="m-0 text-sm font-semibold uppercase tracking-wide">
      {{ title }}
    </h3>
    <ol class="m-0 flex list-none flex-col gap-2 p-0">
      <li
        v-for="(e, i) in entries"
        :key="i"
        class="flex min-w-0 items-center gap-3"
      >
        <span class="w-5 shrink-0 text-right text-lg font-bold text-primary">{{
          i + 1
        }}</span>
        <button
          type="button"
          class="flex min-w-0 flex-1 cursor-pointer items-center gap-3 border-0 bg-transparent p-0 text-left text-inherit"
          @click="open(e.item, $event)"
        >
          <span class="block size-10 shrink-0 overflow-hidden rounded">
            <MediaItemThumb :item="e.item" :size="40" alt="" />
          </span>
          <span class="flex min-w-0 flex-1 flex-col">
            <span class="truncate text-sm font-medium">{{ e.item.name }}</span>
            <span class="text-xs text-muted-foreground">{{
              e.plays === 1
                ? $t("equalizer.house.wrapped.plays_one")
                : $t("equalizer.house.wrapped.plays", [count(e.plays)])
            }}</span>
          </span>
        </button>
      </li>
    </ol>
  </div>
</template>

<script setup lang="ts">
// A numbered top list on a card: songs, artists or albums with their plays. Claude AI, 2026-12-20.
import MediaItemThumb from "@/components/MediaItemThumb.vue";
import { useCanonicalLocale } from "@/composables/useCanonicalLocale";
import { handleMediaItemClick } from "@/helpers/media_item_actions";
import { formatCount } from "@/helpers/statistics_format";
import type { ItemMapping } from "@/plugins/api/interfaces";

defineProps<{
  title: string;
  entries: { item: ItemMapping; plays: number }[];
}>();

const locale = useCanonicalLocale();
const count = (n: number) => formatCount(n, locale.value);
const open = (item: ItemMapping, e: MouseEvent) =>
  void handleMediaItemClick(item, e.clientX, e.clientY);
</script>
