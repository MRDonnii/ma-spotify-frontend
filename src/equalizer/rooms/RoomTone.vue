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
        @click="Object.assign(draft, { bass: 0, treble: 0 })"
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
    <UnsavedBar
      inline
      :unsaved="unsaved"
      :disabled="disabled"
      :text="$t('equalizer.tone.unsaved')"
      :save="() => save(draft.bass, draft.treble)"
      :discard="show"
    />
  </section>
</template>

<script setup lang="ts">
// A change is sent to the speaker when the user saves it, never by itself. Claude AI, 2026-12-20.
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { $t } from "@/plugins/i18n";
import { Minus, Plus, RotateCcw } from "@lucide/vue";
import { computed, reactive, watch } from "vue";
import { num } from "../format";
import UnsavedBar from "../saving/UnsavedBar.vue";
import { TONE_MAX_DB } from "../tone";
import type { Tone } from "./roomData";

const props = defineProps<{
  tone?: Tone;
  /** the version they belong to */
  version: number;
  disabled: boolean;
  /** says whether the speaker has it */
  save: (bass: number, treble: number) => Promise<boolean>;
}>();

const KEYS = ["bass", "treble"] as const;
const STEP_DB = 0.5;
const draft = reactive({ bass: 0, treble: 0 });
const inUse = computed(() => ({
  bass: props.tone?.bass ?? 0,
  treble: props.tone?.treble ?? 0,
}));
const unsaved = computed(() =>
  KEYS.some((key) => draft[key] !== inUse.value[key]),
);
const show = () => void Object.assign(draft, inUse.value);
watch(
  [() => props.version, () => JSON.stringify(inUse.value)],
  ([_v, nextTone], prev) => {
    // Keep a dirty Bass/Treble draft when saving a new EQ version bumps `version`
    if (!prev || prev[1] !== nextTone || !unsaved.value) show();
  },
  { immediate: true },
);
function nudge(key: (typeof KEYS)[number], by: number) {
  draft[key] = Math.max(-TONE_MAX_DB, Math.min(TONE_MAX_DB, draft[key] + by));
}
</script>
