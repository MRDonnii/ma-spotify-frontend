<template>
  <div
    class="sp-tile"
    role="link"
    tabindex="0"
    :title="item.name"
    @click="open"
    @keydown.enter="open"
    @mouseenter="emit('hover', item)"
    @focus="emit('hover', item)"
  >
    <span class="sp-tile__art">
      <img v-if="art.image" :src="art.image" alt="" loading="lazy" />
      <component :is="art.placeholderIcon" v-else class="size-6 opacity-70" />
    </span>
    <span class="sp-tile__name">{{ item.name }}</span>
    <button
      type="button"
      class="sp-play-btn sp-tile__play"
      :aria-label="$t('play')"
      @click.stop="play"
    >
      <Play class="size-5 fill-current" />
    </button>
  </div>
</template>

<script setup lang="ts">
import { itemArtwork } from "@/components/discover/editorialArtwork";
import {
  handleMediaItemClick,
  handlePlayBtnClick,
} from "@/helpers/media_item_actions";
import type { ItemMapping, MediaItemType } from "@/plugins/api/interfaces";
import { Play } from "@lucide/vue";
import { computed } from "vue";

const ART_SIZE = 160;

const props = defineProps<{ item: MediaItemType | ItemMapping }>();
const emit = defineEmits<{
  (e: "hover", item: MediaItemType | ItemMapping): void;
}>();

const art = computed(() => itemArtwork(props.item, ART_SIZE));

function open(e: MouseEvent | KeyboardEvent) {
  const { clientX = 0, clientY = 0 } = e as MouseEvent;
  void handleMediaItemClick(props.item, clientX, clientY);
}

function play(e: MouseEvent) {
  void handlePlayBtnClick(props.item, e.clientX, e.clientY);
}
</script>

<style scoped>
.sp-tile {
  position: relative;
  display: flex;
  align-items: center;
  gap: 12px;
  height: 64px;
  min-width: 0;
  padding-right: 56px;
  border-radius: 6px;
  overflow: hidden;
  background: rgba(255, 255, 255, 0.08);
  cursor: pointer;
  transition: background-color 0.2s ease;
}
:root:not(.dark) .sp-tile {
  background: rgba(0, 0, 0, 0.06);
}
.sp-tile:hover,
.sp-tile:focus-visible {
  background: rgba(255, 255, 255, 0.18);
}
.sp-tile__art {
  flex: 0 0 64px;
  height: 64px;
  display: grid;
  place-items: center;
  background: var(--sp-highlight);
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.5);
}
.sp-tile__art img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.sp-tile__name {
  display: -webkit-box;
  min-width: 0;
  overflow: hidden;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  font-size: 0.95rem;
  font-weight: 700;
  line-height: 1.2;
}
.sp-tile__play {
  position: absolute;
  right: 10px;
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  opacity: 0;
  box-shadow: 0 8px 16px rgba(0, 0, 0, 0.35);
  transition: opacity 0.2s ease;
}
.sp-tile:hover .sp-tile__play,
.sp-tile:focus-within .sp-tile__play {
  opacity: 1;
}
/* hidden only on touch-only devices: a touch screen PC with a mouse still
   reports "hover: none" for its primary input, so ask whether ANY input
   can hover */
@media (any-hover: none) {
  .sp-tile__play {
    display: none;
  }
  .sp-tile {
    padding-right: 8px;
  }
}
@media (max-width: 599px) {
  .sp-tile,
  .sp-tile__art {
    height: 56px;
    flex-basis: 56px;
  }
  .sp-tile__name {
    font-size: 0.85rem;
  }
}
</style>
