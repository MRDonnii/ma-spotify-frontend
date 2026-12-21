<template>
  <div
    class="sp-tile"
    :class="{ 'sp-tile--playing': playing }"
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
    <span v-if="playing" class="sp-tile__bars" aria-hidden="true">
      <i></i><i></i><i></i>
    </span>
    <button
      type="button"
      class="sp-play-btn sp-tile__play"
      :aria-label="$t(playing ? 'pause' : 'play')"
      @click.stop="play"
    >
      <Pause v-if="playing" class="size-5 fill-current" />
      <Play v-else class="size-5 fill-current" />
    </button>
  </div>
</template>

<script setup lang="ts">
import { itemArtwork } from "@/components/discover/editorialArtwork";
import {
  handleMediaItemClick,
  handlePlayBtnClick,
} from "@/helpers/media_item_actions";
import { api } from "@/plugins/api";
import {
  type ItemMapping,
  type MediaItemType,
  PlaybackState,
} from "@/plugins/api/interfaces";
import { store } from "@/plugins/store";
import { Pause, Play } from "@lucide/vue";
import { computed } from "vue";
import { isPlayingFrom } from "./shortcuts";

const ART_SIZE = 160;

const props = defineProps<{ item: MediaItemType | ItemMapping }>();
const emit = defineEmits<{
  (e: "hover", item: MediaItemType | ItemMapping): void;
}>();

const art = computed(() => itemArtwork(props.item, ART_SIZE));

// what the chosen speaker's queue was started from, playing or paused
const isCurrent = computed(() => {
  const queue = store.activePlayerQueue;
  return !!queue?.active && isPlayingFrom(queue.sources, props.item);
});
const playing = computed(
  () =>
    isCurrent.value && store.activePlayerQueue?.state === PlaybackState.PLAYING,
);
const paused = computed(
  () =>
    isCurrent.value && store.activePlayerQueue?.state === PlaybackState.PAUSED,
);

function open(e: MouseEvent | KeyboardEvent) {
  const { clientX = 0, clientY = 0 } = e as MouseEvent;
  void handleMediaItemClick(props.item, clientX, clientY);
}

function play(e: MouseEvent) {
  const player = store.activePlayer;
  if (player && (playing.value || paused.value)) {
    // go on where it was, like Spotify, instead of starting over
    void api.playerCommandPlayPause(player.player_id);
    return;
  }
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
/* the moving bars of the list that plays; the pause button takes their place */
.sp-tile__bars {
  position: absolute;
  right: 20px;
  display: flex;
  align-items: flex-end;
  gap: 2px;
  height: 16px;
  transition: opacity 0.2s ease;
}
.sp-tile__bars i {
  width: 3px;
  height: 100%;
  border-radius: 1px;
  background: var(--sp-accent-hover);
  transform-origin: bottom;
  animation: sp-tile-bars 0.9s ease-in-out infinite alternate;
}
.sp-tile__bars i:nth-child(2) {
  animation-delay: -0.5s;
}
.sp-tile__bars i:nth-child(3) {
  animation-delay: -0.25s;
}
.sp-tile:hover .sp-tile__bars,
.sp-tile:focus-within .sp-tile__bars {
  opacity: 0;
}
@keyframes sp-tile-bars {
  from {
    transform: scaleY(0.25);
  }
  to {
    transform: scaleY(1);
  }
}
@media (prefers-reduced-motion: reduce) {
  .sp-tile__bars i {
    animation: none;
  }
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
  .sp-tile--playing {
    padding-right: 34px;
  }
  .sp-tile .sp-tile__bars {
    right: 10px;
    opacity: 1;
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
