<template>
  <div class="flex flex-col gap-1">
    <div class="relative h-3 overflow-hidden rounded-full bg-muted">
      <div
        class="absolute inset-y-0 left-0 rounded-full transition-[width] duration-75"
        :class="tone"
        :style="{ width: `${fill(level.rms)}%` }"
      ></div>
      <div
        class="absolute inset-y-0 w-0.5 bg-foreground/70"
        :style="{ left: `${fill(level.peak)}%` }"
      ></div>
    </div>
    <div class="flex justify-between text-xs text-muted-foreground">
      <span>{{ $t("equalizer.measure.level") }}</span>
      <span :class="hint ? 'text-amber-600 dark:text-amber-400' : ''">{{
        hint
      }}</span>
    </div>
  </div>
</template>

<script setup lang="ts">
import { $t } from "@/plugins/i18n";
import { computed, ref, watch } from "vue";
import { NOISY_DB } from "./analysis";

const props = defineProps<{
  level: { rms: number; peak: number };
  /** nothing plays: what is heard is the room's own noise */
  idle?: boolean;
}>();

// the quietest moment of the last seconds is the steady noise, not someone speaking
const HISTORY = 120;
const recent: number[] = [];
const noise = ref(-120);
watch(
  () => props.level,
  ({ rms }) => {
    if (!props.idle) {
      recent.length = 0;
      noise.value = -120;
      return;
    }
    recent.push(rms);
    if (recent.length > HISTORY) recent.shift();
    if (recent.length === HISTORY) noise.value = Math.min(...recent);
  },
);

// the bar covers -70 .. 0 dBFS
const fill = (db: number) => Math.max(0, Math.min(100, ((db + 70) / 70) * 100));
const tone = computed(() =>
  props.level.peak > -3
    ? "bg-red-500"
    : props.level.rms > -45
      ? "bg-primary"
      : "bg-muted-foreground/50",
);
const hint = computed(() =>
  props.level.peak > -3
    ? $t("equalizer.measure.too_loud")
    : noise.value > NOISY_DB
      ? $t("equalizer.measure.noisy_now")
      : "",
);
</script>
