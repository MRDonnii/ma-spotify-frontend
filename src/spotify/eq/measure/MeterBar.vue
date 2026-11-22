<template>
  <div class="flex flex-col gap-1">
    <div class="relative h-3 overflow-hidden rounded-full bg-white/8">
      <div
        class="absolute inset-y-0 left-0 rounded-full transition-[width] duration-75"
        :class="tone"
        :style="{ width: `${fill(level.rms)}%` }"
      ></div>
      <div
        class="absolute inset-y-0 w-0.5 bg-white/80"
        :style="{ left: `${fill(level.peak)}%` }"
      ></div>
    </div>
    <div class="flex justify-between text-xs text-muted-foreground">
      <span>{{ $t("spotify.eq.measure.level", [Math.round(level.rms)]) }}</span>
      <span :class="hint ? 'text-amber-400' : ''">{{ hint }}</span>
    </div>
  </div>
</template>

<script setup lang="ts">
import { $t } from "@/plugins/i18n";
import { computed } from "vue";

const props = defineProps<{ level: { rms: number; peak: number } }>();

// the bar covers -70 .. 0 dBFS
const fill = (db: number) => Math.max(0, Math.min(100, ((db + 70) / 70) * 100));
const tone = computed(() =>
  props.level.peak > -3
    ? "bg-red-500"
    : props.level.rms > -45
      ? "bg-primary"
      : "bg-white/40",
);
const hint = computed(() =>
  props.level.peak > -3 ? $t("spotify.eq.measure.too_loud") : "",
);
</script>
