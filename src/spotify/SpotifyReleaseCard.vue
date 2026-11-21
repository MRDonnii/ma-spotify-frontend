<template>
  <EditorialMediaCard :item="album" :fluid="fluid">
    <template #subtitle>
      <span v-if="fresh" class="sp-release__new">{{ $t("spotify.new") }}</span>
      {{ $t(releaseTypeKey(album)) }} • {{ artistNames }}
    </template>
  </EditorialMediaCard>
</template>

<script setup lang="ts">
import EditorialMediaCard from "@/components/discover/EditorialMediaCard.vue";
import type { Album } from "@/plugins/api/interfaces";
import { computed } from "vue";
import { releaseTimestamp } from "./newReleases";
import { isFreshRelease, releaseTypeKey } from "./releaseLabel";

const props = defineProps<{ album: Album; fluid?: boolean }>();

const artistNames = computed(() =>
  props.album.artists.map((artist) => artist.name).join(", "),
);
const fresh = computed(() =>
  isFreshRelease(releaseTimestamp(props.album), Date.now()),
);
</script>

<style scoped>
.sp-release__new {
  margin-right: 4px;
  padding: 1px 5px;
  border-radius: 3px;
  background: var(--sp-accent);
  color: #000;
  font-size: 10px;
  font-weight: 800;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  vertical-align: 1px;
}
</style>
