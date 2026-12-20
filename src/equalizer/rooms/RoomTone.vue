<template>
  <section class="@container flex flex-col gap-3 rounded-lg border bg-card p-4">
    <div class="flex items-start gap-3">
      <div class="min-w-0 flex-1">
        <h2 class="m-0 text-lg font-bold">
          {{ $t("equalizer.tone.title") }}
        </h2>
        <p class="m-0 mt-0.5 text-sm text-muted-foreground">
          {{ $t("equalizer.tone.help", [version]) }}
        </p>
      </div>
      <Button
        variant="ghost"
        size="sm"
        :disabled="disabled || (!draft.bass && !draft.treble)"
        @click="reset"
      >
        <RotateCcw class="size-4" />
        {{ $t("equalizer.tone.reset") }}
      </Button>
    </div>
    <div class="grid gap-4 @lg:grid-cols-2">
      <div v-for="key in KEYS" :key="key">
        <div class="mb-2 flex justify-between text-sm">
          <span class="font-semibold">{{ $t(`equalizer.tone.${key}`) }}</span>
          <span class="tabular-nums text-muted-foreground">
            {{ num(draft[key], 1, true) }} dB
          </span>
        </div>
        <div class="flex items-center gap-3">
          <Button
            variant="secondary"
            size="icon"
            class="size-11 shrink-0 rounded-full"
            :disabled="disabled || draft[key] <= -TONE_MAX_DB"
            :aria-label="
              $t('equalizer.tone.less', [$t(`equalizer.tone.${key}`)])
            "
            @click="nudge(key, -STEP_DB)"
          >
            <Minus class="size-5" />
          </Button>
          <Slider
            :model-value="[draft[key]]"
            :min="-TONE_MAX_DB"
            :max="TONE_MAX_DB"
            :step="STEP_DB"
            :disabled="disabled"
            :thumb-label="$t(`equalizer.tone.${key}`)"
            @update:model-value="(v) => v && (draft[key] = v[0])"
            @value-commit="commit"
          />
          <Button
            variant="secondary"
            size="icon"
            class="size-11 shrink-0 rounded-full"
            :disabled="disabled || draft[key] >= TONE_MAX_DB"
            :aria-label="
              $t('equalizer.tone.more', [$t(`equalizer.tone.${key}`)])
            "
            @click="nudge(key, STEP_DB)"
          >
            <Plus class="size-5" />
          </Button>
        </div>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
// A speaker restarts its music for every change, so a change is sent when the slider is let
// go and nothing more happened for a moment. Claude AI, 2026-12-20.
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { $t } from "@/plugins/i18n";
import { Minus, Plus, RotateCcw } from "@lucide/vue";
import { useDebounceFn } from "@vueuse/core";
import { reactive, watch } from "vue";
import { num } from "../format";
import { TONE_MAX_DB } from "../tone";
import type { Tone } from "./roomData";

const props = defineProps<{
  tone?: Tone;
  /** the version they belong to */
  version: number;
  disabled: boolean;
}>();
const emit = defineEmits<{ change: [bass: number, treble: number] }>();

const KEYS = ["bass", "treble"] as const;
const STEP_DB = 0.5;
/** long enough for a few taps in a row */
const COMMIT_DELAY_MS = 900;
const draft = reactive({ bass: 0, treble: 0 });
watch(
  [() => props.version, () => props.tone, () => props.disabled],
  ([version], old) => {
    // while a change is on its way the sliders stay where they were put
    if (props.disabled && old?.[0] === version) return;
    draft.bass = props.tone?.bass ?? 0;
    draft.treble = props.tone?.treble ?? 0;
  },
  { immediate: true },
);
const commit = useDebounceFn(
  () => emit("change", draft.bass, draft.treble),
  COMMIT_DELAY_MS,
);
function nudge(key: (typeof KEYS)[number], by: number) {
  draft[key] = Math.max(-TONE_MAX_DB, Math.min(TONE_MAX_DB, draft[key] + by));
  void commit();
}
function reset() {
  draft.bass = 0;
  draft.treble = 0;
  emit("change", 0, 0);
}
</script>
