<template>
  <section class="sp-releases">
    <header class="sp-releases__head">
      <h1 class="sp-releases__title">{{ $t("spotify.new_releases") }}</h1>
      <p class="sp-releases__sub">{{ $t("spotify.new_releases_subtitle") }}</p>
    </header>
    <div v-if="loading && !releases.length" class="sp-releases__grid">
      <EditorialCardSkeleton v-for="n in SKELETONS" :key="n" />
    </div>
    <p v-else-if="!releases.length" class="sp-releases__empty">
      {{ $t("spotify.new_releases_empty") }}
    </p>
    <div v-else class="sp-releases__grid">
      <SpotifyReleaseCard
        v-for="album in releases"
        :key="album.uri"
        :album="album"
        fluid
      />
    </div>
  </section>
</template>

<script setup lang="ts">
import EditorialCardSkeleton from "@/components/discover/EditorialCardSkeleton.vue";
import { onMounted } from "vue";
import SpotifyReleaseCard from "./SpotifyReleaseCard.vue";
import { useNewReleases } from "./useNewReleases";

const SKELETONS = 12;

const { releases, loading, load } = useNewReleases();
onMounted(() => void load());
</script>

<style scoped>
.sp-releases {
  padding: 24px 28px 48px;
}
.sp-releases__head {
  margin-bottom: 20px;
}
.sp-releases__title {
  margin: 0;
  font-size: clamp(1.75rem, 3vw, 2.5rem);
  font-weight: 800;
  letter-spacing: -0.02em;
}
.sp-releases__sub,
.sp-releases__empty {
  margin: 4px 0 0;
  color: var(--sp-text-sub);
  font-size: 14px;
}
.sp-releases__grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(168px, 1fr));
  gap: 8px;
}
@media (max-width: 600px) {
  .sp-releases {
    padding: 16px 16px 32px;
  }
  .sp-releases__grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
