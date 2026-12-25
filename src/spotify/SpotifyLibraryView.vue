<template>
  <div class="sp-library">
    <header class="sp-library__head">
      <h1 class="sp-library__title">{{ $t("spotify.your_library") }}</h1>
      <router-link
        v-for="item in iconItems"
        :key="item.id"
        :to="item.path"
        class="sp-library__icon"
        :aria-label="$t(item.label)"
        :title="$t(item.label)"
      >
        <component :is="item.icon" class="size-6" />
      </router-link>
      <SpotifyProfileButton />
    </header>
    <nav class="sp-library__chips ma-scroll" :aria-label="$t('library')">
      <router-link
        v-for="item in chipItems"
        :key="item.id"
        :to="item.path"
        class="sp-chip"
      >
        <component :is="item.icon" class="size-4" />
        {{ $t(item.label) }}
      </router-link>
    </nav>
    <div class="sp-card__label">{{ $t("playlists") }}</div>
    <SpotifyPlaylistList class="sp-library__list" />
  </div>
</template>

<script setup lang="ts">
import { getMenuItems } from "@/components/navigation/utils/getMenuItems";
import { computed } from "vue";
import SpotifyPlaylistList from "./SpotifyPlaylistList.vue";
import SpotifyProfileButton from "./SpotifyProfileButton.vue";

// home and search have their own tabs; settings sits as an icon in the header
const TAB_ITEMS = new Set(["discover", "search"]);
const ICON_ITEMS = new Set(["settings"]);

const visibleItems = computed(() =>
  getMenuItems().filter((item) => !item.hidden && !item.action),
);
const chipItems = computed(() =>
  visibleItems.value.filter(
    (item) => !TAB_ITEMS.has(item.id) && !ICON_ITEMS.has(item.id),
  ),
);
const iconItems = computed(() =>
  visibleItems.value.filter((item) => ICON_ITEMS.has(item.id)),
);
</script>

<style scoped>
.sp-library {
  display: flex;
  flex-direction: column;
  flex: 1 1 auto;
  min-height: calc(100dvh - var(--bottom-bars-height, 144px));
  padding-top: 12px;
}
.sp-library__head {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 16px 12px;
}
.sp-library__title {
  flex: 1 1 auto;
  font-size: 1.6rem;
  font-weight: 800;
  letter-spacing: -0.02em;
}
.sp-library__icon {
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  border-radius: 999px;
  color: inherit;
}
.sp-library__icon:hover {
  background: var(--sp-highlight);
}
.sp-library__chips {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  padding: 0 16px 8px;
}
.sp-library__chips .sp-chip {
  text-decoration: none;
}
.sp-library__list {
  flex: 1 1 280px;
  min-height: 240px;
  padding-bottom: 12px;
}
.sp-library__list :deep(.sp-playlists__row) {
  padding: 0 16px;
}
</style>
