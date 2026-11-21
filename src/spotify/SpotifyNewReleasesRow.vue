<template>
  <EditorialShelf
    v-if="editMode || loading || shown.length"
    :title="$t('spotify.new_releases')"
    :subtitle="$t('spotify.new_releases_subtitle')"
    :view-all-to="editMode || !shown.length ? undefined : '/new-releases'"
    :dimmed="dimmed"
  >
    <template v-if="$slots.actions" #actions>
      <slot name="actions"></slot>
    </template>
    <template v-if="loading && !shown.length">
      <EditorialCardSkeleton v-for="n in SKELETONS" :key="n" />
    </template>
    <SpotifyReleaseCard
      v-for="album in shown"
      :key="album.uri"
      :album="album"
    />
  </EditorialShelf>
</template>

<script setup lang="ts">
import EditorialCardSkeleton from "@/components/discover/EditorialCardSkeleton.vue";
import EditorialShelf from "@/components/discover/EditorialShelf.vue";
import { computed, onMounted, watch } from "vue";
import SpotifyReleaseCard from "./SpotifyReleaseCard.vue";
import { NEW_RELEASES_ROW_LIMIT, useNewReleases } from "./useNewReleases";

const SKELETONS = 6;

const props = defineProps<{
  editMode?: boolean;
  dimmed?: boolean;
  /** a hidden row does not fetch until it is shown */
  active: boolean;
}>();

const { releases, loading, load } = useNewReleases();
const shown = computed(() => releases.value.slice(0, NEW_RELEASES_ROW_LIMIT));

onMounted(() => {
  if (props.active) void load();
});
watch(
  () => props.active,
  (active) => {
    if (active) void load();
  },
);
</script>
