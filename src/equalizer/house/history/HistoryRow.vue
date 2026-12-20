<template>
  <li class="flex min-w-0 items-center gap-3 py-2">
    <button
      type="button"
      class="shrink-0 cursor-pointer rounded border-0 bg-transparent p-0"
      :aria-label="$t('equalizer.house.history.open', [row.item.name])"
      @click="open($event)"
    >
      <MediaItemThumb :item="shown" :size="48" alt="" />
    </button>
    <div class="flex min-w-0 flex-1 flex-col">
      <span class="truncate text-sm font-medium">{{ row.item.name }}</span>
      <span class="truncate text-xs text-muted-foreground">
        <template v-if="artists.length">{{ artists.join(", ") }}</template>
        <template v-else-if="full === null">{{
          $t("equalizer.house.history.not_found")
        }}</template>
        <template v-else>&nbsp;</template>
      </span>
      <span class="flex flex-wrap gap-x-2 text-xs text-muted-foreground">
        <span>{{ clock(row.time) }}</span>
        <span>· {{ roomName(row.room) }}</span>
        <span v-if="row.times.length > 1" class="font-medium text-primary">
          · {{ $t("equalizer.house.history.played_times", [row.times.length]) }}
        </span>
      </span>
    </div>
    <Button
      variant="ghost"
      size="icon"
      class="size-11 shrink-0"
      :aria-label="$t('equalizer.house.history.play', [row.item.name])"
      @click="play(QueueOption.PLAY, $event)"
    >
      <Play class="size-5" />
    </Button>
    <Button
      variant="ghost"
      size="icon"
      class="size-11 shrink-0"
      :aria-label="$t('equalizer.house.history.more', [row.item.name])"
      @click="menu($event)"
    >
      <EllipsisVertical class="size-5" />
    </Button>
  </li>
</template>

<script setup lang="ts">
// One row of the history: the song, when and where it played, and what can be done with it
// (the frontend's own menu has "add to queue" and "go to artist / album"). Claude AI, 2026-12-20.
import MediaItemThumb from "@/components/MediaItemThumb.vue";
import { Button } from "@/components/ui/button";
import {
  handleMediaItemClick,
  handleMenuBtnClick,
  handlePlayBtnClick,
} from "@/helpers/media_item_actions";
import { api } from "@/plugins/api";
import {
  QueueOption,
  type ItemMapping,
  type MediaItemType,
} from "@/plugins/api/interfaces";
import { $t } from "@/plugins/i18n";
import { store } from "@/plugins/store";
import { EllipsisVertical, Play } from "@lucide/vue";
import { computed } from "vue";
import { toast } from "vue-sonner";
import { clock, roomName } from "./names";
import type { HistoryRow } from "./timeline";
import { artistNames } from "./useHistory";

const props = defineProps<{
  row: HistoryRow<ItemMapping>;
  /** the full song; null when it was not found, undefined while it is looked up */
  full: MediaItemType | null | undefined;
}>();

const shown = computed(() => props.full ?? props.row.item);
const artists = computed(() => artistNames(props.full));

const point = (e: MouseEvent) => [e.clientX, e.clientY] as const;

function open(e: MouseEvent) {
  void handleMediaItemClick(shown.value, ...point(e));
}

function menu(e: MouseEvent) {
  handleMenuBtnClick(shown.value, ...point(e));
}

/** On the speaker in use; without one in the room it played in; else the frontend asks where. */
async function play(option: QueueOption, e: MouseEvent) {
  const queueId =
    (store.activePlayer?.available ? store.activePlayer.player_id : null) ??
    (props.row.room && api.players[props.row.room]?.available
      ? props.row.room
      : null);
  if (!queueId) {
    void handlePlayBtnClick(shown.value, ...point(e), undefined, true);
    return;
  }
  try {
    await api.playMedia(shown.value, option, {
      queue_id: queueId,
      suppressGlobalError: true,
    });
    toast.success(
      $t("equalizer.house.history.playing", [
        props.row.item.name,
        roomName(queueId),
      ]),
    );
  } catch (err) {
    toast.error(
      $t("equalizer.house.history.play_failed", [
        props.row.item.name,
        err instanceof Error ? err.message : String(err),
      ]),
    );
  }
}
</script>
