<template>
  <div v-if="adjustable" class="flex flex-col gap-1">
    <div class="flex justify-between text-sm">
      <span>{{ $t("equalizer.measure.volume") }}</span>
      <span class="tabular-nums text-muted-foreground">{{ shown }}</span>
    </div>
    <div class="flex items-center gap-3">
      <Button
        variant="secondary"
        size="icon"
        class="shrink-0 rounded-full"
        :disabled="disabled"
        :aria-label="$t('equalizer.measure.volume_down')"
        @click="set(shown - STEP)"
      >
        <Minus class="size-4" />
      </Button>
      <Slider
        :model-value="[shown]"
        :min="0"
        :max="100"
        :disabled="disabled"
        :thumb-label="$t('equalizer.measure.volume')"
        @update:model-value="(v) => v && (dragged = v[0])"
        @value-commit="(v) => set(v[0])"
      />
      <Button
        variant="secondary"
        size="icon"
        class="shrink-0 rounded-full"
        :disabled="disabled"
        :aria-label="$t('equalizer.measure.volume_up')"
        @click="set(shown + STEP)"
      >
        <Plus class="size-4" />
      </Button>
    </div>
    <div
      v-if="warning"
      class="flex flex-wrap items-center gap-x-3 text-sm text-amber-600 dark:text-amber-400"
    >
      {{ $t(`equalizer.measure.volume_${warning}`) }}
      <Button
        v-if="warning === 'muted'"
        variant="outline"
        size="sm"
        :disabled="disabled"
        @click="api.playerCommandVolumeMute(playerId, false)"
      >
        {{ $t("equalizer.measure.unmute") }}
      </Button>
    </div>
  </div>
</template>

<script setup lang="ts">
// The speaker's volume inside the measuring dialog, which covers the player. Claude AI.
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { api } from "@/plugins/api";
import { $t } from "@/plugins/i18n";
import { Minus, Plus } from "@lucide/vue";
import { computed, ref } from "vue";

const STEP = 2;
const LOW = 10;
const HIGH = 85;
const props = defineProps<{ playerId: string; disabled?: boolean }>();

const player = computed(() => api.players[props.playerId]);
const adjustable = computed(
  () => typeof player.value?.volume_level === "number",
);
const dragged = ref<number | null>(null);
const shown = computed(() =>
  Math.round(dragged.value ?? player.value?.volume_level ?? 0),
);
const warning = computed(() => {
  if (player.value?.volume_muted) return "muted";
  if (shown.value < LOW) return "low";
  return shown.value > HIGH ? "high" : null;
});

async function set(volume: number) {
  const next = Math.max(0, Math.min(100, volume));
  dragged.value = next;
  try {
    await api.playerCommandVolumeSet(props.playerId, next);
  } catch {
    // the number falls back to what the speaker has
  } finally {
    if (dragged.value === next) dragged.value = null;
  }
}
</script>
