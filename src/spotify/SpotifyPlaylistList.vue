<template>
  <div ref="scroller" class="sp-playlists ma-scroll" :class="{ compact }">
    <p v-if="loaded && !playlists.length" class="sp-playlists__empty">
      {{ $t("spotify.no_playlists") }}
    </p>
    <div
      v-else
      class="relative w-full"
      :style="{ height: `${virtualizer.getTotalSize()}px` }"
    >
      <router-link
        v-for="row in virtualizer.getVirtualItems()"
        :key="playlists[row.index]!.uri"
        :to="playlistRoute(playlists[row.index]!)"
        class="sp-playlists__row"
        :class="{ active: isActive(playlists[row.index]!) }"
        :style="{
          height: `${row.size}px`,
          transform: `translateY(${row.start}px)`,
        }"
        :title="playlists[row.index]!.name"
      >
        <span class="sp-playlists__thumb">
          <img
            v-if="thumb(playlists[row.index]!)"
            :src="thumb(playlists[row.index]!)"
            alt=""
            loading="lazy"
            decoding="async"
          />
          <ListMusic v-else class="size-5 opacity-70" />
        </span>
        <span v-if="!compact" class="sp-playlists__text">
          <span class="sp-playlists__name">{{
            playlists[row.index]!.name
          }}</span>
          <span class="sp-playlists__sub">
            {{ $t("playlist") }}
            <template v-if="playlists[row.index]!.owner">
              · {{ playlists[row.index]!.owner }}</template
            >
          </span>
        </span>
      </router-link>
    </div>
  </div>
</template>

<script setup lang="ts">
import { getImageThumbForItem } from "@/helpers/utils";
import { ImageType, type Playlist } from "@/plugins/api/interfaces";
import { ListMusic } from "@lucide/vue";
import { useVirtualizer } from "@tanstack/vue-virtual";
import { computed, ref } from "vue";
import { useRoute } from "vue-router";
import { useLibraryPlaylists } from "./useLibraryPlaylists";

const ROW_HEIGHT = 56;
const COMPACT_ROW_HEIGHT = 48;
const THUMB_SIZE = 96;
const OVERSCAN = 6;

const props = withDefaults(defineProps<{ compact?: boolean }>(), {
  compact: false,
});

const route = useRoute();
const scroller = ref<HTMLElement | null>(null);
const { playlists, loaded } = useLibraryPlaylists();

const virtualizer = useVirtualizer(
  computed(() => ({
    count: playlists.value.length,
    getScrollElement: () => scroller.value,
    estimateSize: () => (props.compact ? COMPACT_ROW_HEIGHT : ROW_HEIGHT),
    overscan: OVERSCAN,
  })),
);

const thumb = (item: Playlist) =>
  getImageThumbForItem(item, ImageType.THUMB, THUMB_SIZE);

const playlistRoute = (item: Playlist) => ({
  name: "playlist",
  params: { provider: item.provider, itemId: item.item_id },
});

const isActive = (item: Playlist) =>
  route.name === "playlist" &&
  route.params.itemId === item.item_id &&
  route.params.provider === item.provider;
</script>

<style scoped>
.sp-playlists {
  min-height: 0;
  flex: 1 1 auto;
  overflow-y: auto;
  padding: 0 8px 8px;
}
.sp-playlists__empty {
  padding: 8px 12px;
  font-size: 0.85rem;
  color: var(--muted-foreground);
}
.sp-playlists__row {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 0 8px;
  border-radius: 6px;
  color: inherit;
  text-decoration: none;
}
.sp-playlists__row:hover {
  background: rgba(255, 255, 255, 0.07);
}
.sp-playlists__row.active {
  background: rgba(255, 255, 255, 0.12);
}
.compact .sp-playlists__row {
  justify-content: center;
  padding: 0;
}
.sp-playlists__thumb {
  flex: 0 0 auto;
  width: 44px;
  height: 44px;
  border-radius: 4px;
  overflow: hidden;
  display: grid;
  place-items: center;
  background: #282828;
}
.compact .sp-playlists__thumb {
  width: 36px;
  height: 36px;
}
.sp-playlists__thumb img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.sp-playlists__text {
  display: flex;
  min-width: 0;
  flex: 1 1 auto;
  flex-direction: column;
  line-height: 1.25;
}
.sp-playlists__name {
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  font-size: 0.95rem;
  font-weight: 500;
}
.sp-playlists__sub {
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  font-size: 0.8rem;
  color: var(--muted-foreground);
}
</style>
