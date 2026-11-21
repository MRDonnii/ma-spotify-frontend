<template>
  <EditorialShelf
    v-if="editMode || playlists.length"
    :title="$t('spotify.your_playlists')"
    :view-all-to="editMode ? undefined : '/playlists'"
    :dimmed="dimmed"
  >
    <template v-if="$slots.actions" #actions>
      <slot name="actions"></slot>
    </template>
    <EditorialMediaCard
      v-for="item in shelfPlaylists"
      :key="item.uri"
      :item="item"
    />
  </EditorialShelf>
</template>

<script setup lang="ts">
import EditorialMediaCard from "@/components/discover/EditorialMediaCard.vue";
import EditorialShelf from "@/components/discover/EditorialShelf.vue";
import { computed } from "vue";
import { useLibraryPlaylists } from "./useLibraryPlaylists";

const SHELF_PLAYLIST_COUNT = 20;

defineProps<{ editMode?: boolean; dimmed?: boolean; active?: boolean }>();

const { playlists } = useLibraryPlaylists();
const shelfPlaylists = computed(() =>
  playlists.value.slice(0, SHELF_PLAYLIST_COUNT),
);
</script>
