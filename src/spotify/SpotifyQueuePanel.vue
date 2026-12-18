<template>
  <div class="flex min-h-0 flex-1 flex-col">
    <QueueContextBar class="px-4" :containers="playingFrom" />
    <div
      ref="queueScrollRef"
      class="sp-queue ma-scroll"
      :style="`--queue-title-size: ${queueTitleFontSize}; --queue-subtitle-size: ${queueSubtitleFontSize};`"
    >
      <div v-if="queueEnded" class="sp-queue__note">
        {{ $t("queue_ended") }}
      </div>
      <div v-if="!totalItems" class="sp-queue__note">
        {{ $t("queue_empty") }}
      </div>
      <!-- virtual spacer sized to the whole queue; only visible rows render -->
      <div
        v-else
        class="relative w-full"
        :class="{ 'sp-queue--dragging': isDragging }"
        :style="{ height: `${totalSize}px` }"
      >
        <div
          v-for="row in virtualRows"
          :key="row.index"
          :ref="measureRow"
          :data-index="row.index"
          class="sp-queue__row"
          :style="{
            transform: `translateY(${row.vItem.start}px)`,
          }"
        >
          <div v-if="row.divider" class="sp-queue__divider">
            <span>{{ $t(row.divider) }}</span>
            <span
              v-if="row.divider === 'up_next' && upNextCount"
              class="sp-queue__count"
              >{{ upNextCount }}</span
            >
          </div>
          <!-- only the item slides aside during a drag, not the divider -->
          <div
            class="sp-queue__item"
            :class="{ 'opacity-80': row.autoplay }"
            :style="{ transform: `translateY(${rowOffset(row.index)}px)` }"
          >
            <QueueListItem
              v-if="row.item"
              :item="row.item"
              :state="row.state"
              :is-playing="playerActive"
              :dragging="draggingIndex === row.index"
              :marquee-sync="hoveredMarqueeSync"
              :request-badge-color="requestBadgeColor"
              :boost-badge-color="boostBadgeColor"
              @menu="(e: Event) => openQueueItemMenu(e, row.index)"
              @dragstart="(e: PointerEvent) => startItemDrag(e, row.index)"
            />
            <div v-else class="sp-queue__skeleton"></div>
          </div>
        </div>
        <div
          v-if="isDragging && draggedItem"
          class="sp-queue__ghost"
          :style="{ transform: `translateY(${ghostY}px)` }"
        >
          <QueueListItem
            :item="draggedItem"
            state="upcoming"
            ghost
            :request-badge-color="requestBadgeColor"
            :boost-badge-color="boostBadgeColor"
          />
        </div>
      </div>
      <QueueAutoplayFooter
        v-if="totalItems"
        :has-autoplay-items="hasAutoplayItems"
      />
    </div>
  </div>
</template>

<script setup lang="ts">
import QueueListItem from "@/layouts/default/PlayerOSD/QueueListItem.vue";
import QueueAutoplayFooter from "@/layouts/default/PlayerOSD/QueueAutoplayFooter.vue";
import QueueContextBar from "@/layouts/default/PlayerOSD/QueueContextBar.vue";
import { useFullscreenQueue } from "@/layouts/default/PlayerOSD/useFullscreenQueue";
import { ref } from "vue";
import { sidePanelTab } from "./panel";

// the docked panel never shows lyrics
const showLyrics = ref(false);

const {
  queueScrollRef,
  virtualRows,
  totalItems,
  upNextCount,
  hasAutoplayItems,
  playingFrom,
  queueEnded,
  totalSize,
  measureRow,
  playerActive,
  hoveredMarqueeSync,
  requestBadgeColor,
  boostBadgeColor,
  queueTitleFontSize,
  queueSubtitleFontSize,
  openQueueItemMenu,
  startItemDrag,
  draggingIndex,
  isDragging,
  draggedItem,
  ghostY,
  rowOffset,
} = useFullscreenQueue(showLyrics, () => sidePanelTab.value === "queue");
</script>

<style scoped>
.sp-queue {
  min-height: 0;
  flex: 1 1 auto;
  overflow-y: auto;
  padding: 0 8px 16px;
  --text-color: var(--foreground);
}
.sp-queue__note {
  padding: 24px 12px;
  color: var(--muted-foreground);
  text-align: center;
}
.sp-queue__row {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
}
.sp-queue--dragging .sp-queue__item {
  transition: transform 0.18s cubic-bezier(0.2, 0, 0, 1);
}
.sp-queue__divider {
  display: flex;
  align-items: baseline;
  gap: 8px;
  padding: 16px 8px 6px;
  font-size: 1rem;
  font-weight: 700;
}
.sp-queue__count {
  font-size: 0.8rem;
  font-weight: 600;
  color: var(--muted-foreground);
}
.sp-queue__skeleton {
  height: 56px;
  margin: 4px 8px;
  border-radius: 6px;
  background: rgba(255, 255, 255, 0.04);
}
.sp-queue__ghost {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  z-index: 2;
  pointer-events: none;
  border-radius: 8px;
  background: var(--sp-highlight);
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.5);
}
</style>
