<template>
  <div
    class="fam-card ma-tap group relative box-border shrink-0 cursor-pointer rounded-lg p-2 text-left transition-colors hover:bg-foreground/8"
    :class="fluid ? 'w-full' : 'fam-card--tile'"
    role="button"
    tabindex="0"
    :aria-busy="busy || undefined"
    @click="emit('open')"
    @keydown.enter.self="emit('open')"
    @keydown.space.self.prevent="emit('open')"
  >
    <div
      class="fam-card__art relative aspect-square overflow-hidden rounded-lg shadow-md"
      :style="artStyle"
    >
      <img
        v-if="image"
        class="absolute inset-0 size-full object-cover"
        loading="lazy"
        :src="image"
        alt=""
        @error="failed = true"
      />
      <span
        v-else
        class="absolute inset-0 flex items-center justify-center"
        aria-hidden="true"
      >
        <component
          :is="placeholderIcon"
          class="size-[40%] text-white/80 drop-shadow-md"
        />
      </span>
      <FamilyBadges :badges="badges" small class="absolute left-1.5 top-1.5" />
      <button
        type="button"
        class="absolute bottom-1.5 right-1.5 inline-flex size-10 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg transition-transform hover:scale-105 disabled:opacity-60"
        :aria-label="
          $t('equalizer.house.family.play_as', [
            item.name,
            badges[0]?.name ?? '',
          ])
        "
        :disabled="busy"
        @click.stop="emit('play')"
      >
        <Spinner v-if="busy" class="size-4" />
        <Play v-else class="size-4" fill="currentColor" :stroke-width="0" />
      </button>
    </div>
    <div class="mt-2.5 min-w-0">
      <div class="truncate text-sm font-semibold">{{ item.name }}</div>
      <div class="truncate text-xs text-muted-foreground">{{ subtitle }}</div>
    </div>
  </div>
</template>

<script setup lang="ts">
// One card of the family's music: the cover, whose it is (small round letters), a play button
// that plays it as its member, and the title. Looks like the cards of the other home rows.
// Claude AI, 2026-12-21.
import {
  itemArtwork,
  placeholderArtwork,
} from "@/components/discover/editorialArtwork";
import { Spinner } from "@/components/ui/spinner";
import { $t } from "@/plugins/i18n";
import { Heart, Play } from "@lucide/vue";
import { computed, ref, watch } from "vue";
import FamilyBadges, { type Badge } from "./FamilyBadges.vue";
import { isLiked, type FamilyItem } from "./items";

const ART_SIZE = 320;

const props = defineProps<{
  item: FamilyItem;
  badges: Badge[];
  busy?: boolean;
  fluid?: boolean;
}>();
const emit = defineEmits<{ (e: "open"): void; (e: "play"): void }>();

const failed = ref(false);
watch(
  () => props.item.key,
  () => (failed.value = false),
);
const liked = computed(() => isLiked(props.item));
const art = computed(() => {
  const it = props.item.item;
  if (!it || failed.value) return null;
  return itemArtwork(it, ART_SIZE);
});
const image = computed(() => art.value?.image);
const placeholderIcon = computed(() => {
  if (liked.value) return Heart;
  const it = props.item.item;
  return (it && placeholderArtwork(it).placeholderIcon) || Play;
});
const artStyle = computed(() => {
  if (liked.value)
    return {
      background: `linear-gradient(135deg, ${props.badges[0]?.colour ?? "#1db954"}, #312e81)`,
    };
  return { background: art.value?.gradient ?? "rgba(127,127,127,0.25)" };
});
const subtitle = computed(() => {
  const reason = props.item.reason;
  if (reason === "bedtime") return $t("equalizer.house.family.reason_bedtime");
  if (reason === "liked") return props.badges.map((b) => b.name).join(", ");
  return $t(props.item.mediaType);
});
</script>

<style scoped>
.fam-card--tile {
  width: calc(var(--ed-tile-art, 168px) + 16px);
  scroll-snap-align: start;
}
.ma-tap:active {
  transform: scale(0.97);
}
</style>
