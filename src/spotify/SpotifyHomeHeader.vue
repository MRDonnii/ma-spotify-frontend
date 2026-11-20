<template>
  <section
    class="sp-home-head"
    :style="{ '--sp-head-color': headColor }"
    data-testid="spotify-home-header"
  >
    <div class="sp-home-head__bar">
      <h1 class="sp-home-head__greeting">{{ $t(greeting) }}</h1>
      <div class="sp-home-head__actions">
        <SpotifySpeakerChip v-if="store.mobileLayout" />
        <slot name="actions"></slot>
        <SpotifyProfileButton />
      </div>
    </div>
    <div v-if="shortcuts.length" class="sp-home-head__grid">
      <SpotifyShortcutTile
        v-for="item in shortcuts"
        :key="item.uri"
        :item="item"
        @hover="hovered = $event"
      />
    </div>

    <EditorialShelf
      v-if="playlists.length"
      class="sp-home-head__shelf"
      :title="$t('spotify.your_playlists')"
    >
      <template #actions>
        <router-link to="/playlists" class="sp-show-all">
          {{ $t("spotify.show_all") }}
        </router-link>
      </template>
      <EditorialMediaCard
        v-for="item in shelfPlaylists"
        :key="item.uri"
        :item="item"
      />
    </EditorialShelf>
  </section>
</template>

<script setup lang="ts">
import EditorialMediaCard from "@/components/discover/EditorialMediaCard.vue";
import EditorialShelf from "@/components/discover/EditorialShelf.vue";
import { getImageThumbForItem } from "@/helpers/utils";
import { api } from "@/plugins/api";
import {
  EventType,
  ImageType,
  type ItemMapping,
  type MediaItemType,
} from "@/plugins/api/interfaces";
import { $t } from "@/plugins/i18n";
import { store } from "@/plugins/store";
import { useDebounceFn, useIntervalFn } from "@vueuse/core";
import { toast } from "vue-sonner";
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import { useArtworkColor } from "./artworkColor";
import { greetingKey } from "./greeting";
import SpotifyProfileButton from "./SpotifyProfileButton.vue";
import SpotifyShortcutTile from "./SpotifyShortcutTile.vue";
import SpotifySpeakerChip from "./SpotifySpeakerChip.vue";
import { useLibraryPlaylists } from "./useLibraryPlaylists";

const SHORTCUT_COUNT = 8;
const SHELF_PLAYLIST_COUNT = 20;
const COLOR_SAMPLE_SIZE = 64;
const GREETING_REFRESH_MS = 60_000;
const REFRESH_DEBOUNCE_MS = 1500;

const shortcuts = ref<(MediaItemType | ItemMapping)[]>([]);
const hovered = ref<MediaItemType | ItemMapping>();
const greeting = ref(greetingKey());
useIntervalFn(() => (greeting.value = greetingKey()), GREETING_REFRESH_MS);

const { playlists } = useLibraryPlaylists();
const shelfPlaylists = computed(() =>
  playlists.value.slice(0, SHELF_PLAYLIST_COUNT),
);

// the header takes the colour of the hovered (or first) shortcut, like Spotify
const colorSource = computed(() =>
  getImageThumbForItem(
    hovered.value ?? shortcuts.value[0],
    ImageType.THUMB,
    COLOR_SAMPLE_SIZE,
  ),
);
const headColor = useArtworkColor(colorSource);

async function loadShortcuts() {
  try {
    shortcuts.value = await api.getRecentlyPlayedItems(SHORTCUT_COUNT);
  } catch {
    toast.error($t("spotify.recents_load_failed"));
  }
}
const refreshShortcuts = useDebounceFn(loadShortcuts, REFRESH_DEBOUNCE_MS);

let unsubscribe: (() => void) | undefined;
onMounted(() => {
  void loadShortcuts();
  unsubscribe = api.subscribe(EventType.MEDIA_ITEM_PLAYED, refreshShortcuts);
});
onBeforeUnmount(() => unsubscribe?.());
</script>

<style scoped>
.sp-home-head {
  --sp-head-pad: 28px;
  position: relative;
  padding: 16px var(--sp-head-pad) 8px;
  isolation: isolate;
}
/* the artwork colour fades into the page; it only changes on hover, so the
   transition is the one animation here */
.sp-home-head::before {
  content: "";
  position: absolute;
  inset: 0 0 auto;
  height: 340px;
  z-index: -1;
  background: linear-gradient(
    180deg,
    color-mix(in srgb, var(--sp-head-color) 85%, transparent) 0%,
    transparent 100%
  );
  transition: background 0.6s ease;
}
.sp-home-head__bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin: 8px 0 20px;
}
.sp-home-head__greeting {
  font-size: clamp(1.6rem, 3vw, 2rem);
  font-weight: 800;
  letter-spacing: -0.02em;
}
.sp-home-head__actions {
  display: flex;
  align-items: center;
  gap: 8px;
}
.sp-home-head__grid {
  display: grid;
  /* four columns on a wide page, fewer as the side panel or the window
     narrows it */
  grid-template-columns: repeat(auto-fill, minmax(max(240px, 23%), 1fr));
  gap: 10px 12px;
}
@media (max-width: 599px) {
  .sp-home-head {
    --sp-head-pad: 16px;
    padding-top: 8px;
  }
  .sp-home-head__greeting {
    font-size: 1.5rem;
  }
  .sp-home-head__grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
  }
}
/* the shelf pads its own track; pull it out so titles line up with the grid */
.sp-home-head__shelf {
  margin: 28px calc(-1 * var(--sp-head-pad)) 0;
}
.sp-show-all {
  font-size: 0.85rem;
  font-weight: 700;
  color: var(--muted-foreground);
  text-decoration: none;
}
.sp-show-all:hover {
  color: var(--foreground);
  text-decoration: underline;
}
</style>
