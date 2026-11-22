<template>
  <div class="flex flex-col gap-4">
    <MeasureGraph
      :freqs="RESPONSE_FREQS"
      :curves="curves"
      :shade-below="fit.lowerLimit"
    />
    <p class="m-0 text-xs text-muted-foreground">
      {{ $t("spotify.eq.measure.result_help", [Math.round(fit.lowerLimit)]) }}
    </p>

    <div class="grid gap-3 sm:grid-cols-2">
      <label class="flex flex-col gap-1 text-sm">
        {{ $t("spotify.eq.measure.target") }}
        <NativeSelect v-model="kind" class="h-9 text-sm">
          <NativeSelectOption v-for="k in KINDS" :key="k" :value="k">
            {{ $t(`spotify.eq.measure.target_${k}`) }}
          </NativeSelectOption>
        </NativeSelect>
      </label>
      <label class="flex flex-col gap-1 text-sm">
        {{ $t("spotify.eq.measure.mode") }}
        <NativeSelect v-model="mode" class="h-9 text-sm">
          <NativeSelectOption value="new">{{
            $t("spotify.eq.measure.mode_new")
          }}</NativeSelectOption>
          <NativeSelectOption value="add">{{
            $t("spotify.eq.measure.mode_add")
          }}</NativeSelectOption>
        </NativeSelect>
      </label>
    </div>
    <div v-if="kind === 'custom'" class="grid gap-3 sm:grid-cols-2">
      <div v-for="key in ['bass', 'treble'] as const" :key="key">
        <div class="mb-1 flex justify-between text-xs text-muted-foreground">
          <span>{{ $t(`spotify.eq.measure.custom_${key}`) }}</span>
          <span>{{ custom[key].toFixed(1) }} dB</span>
        </div>
        <Slider
          :model-value="[custom[key]]"
          :min="-6"
          :max="8"
          :step="0.5"
          @update:model-value="(v) => v && (custom[key] = v[0])"
        />
      </div>
    </div>

    <div class="rounded-md bg-white/5 p-3 text-sm">
      <p class="m-0 font-semibold">
        {{ $t("spotify.eq.measure.bands_found", [fit.bands.length]) }}
      </p>
      <ul
        class="m-0 mt-1 flex flex-wrap gap-x-4 gap-y-1 p-0 text-xs text-muted-foreground"
      >
        <li v-for="b in fit.bands" :key="b.id" class="list-none tabular-nums">
          {{ formatFreq(b.freq) }} {{ b.gain > 0 ? "+" : ""
          }}{{ b.gain.toFixed(1) }} dB Q {{ b.q.toFixed(1) }}
        </li>
      </ul>
    </div>

    <div class="flex flex-wrap gap-2">
      <Button :disabled="!fit.bands.length" @click="apply">
        <Check class="size-4" />
        {{ $t("spotify.eq.measure.use") }}
      </Button>
      <slot name="actions"></slot>
    </div>
  </div>
</template>

<script setup lang="ts">
import { Button } from "@/components/ui/button";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import { Slider } from "@/components/ui/slider";
import { $t } from "@/plugins/i18n";
import { Check } from "@lucide/vue";
import { computed, reactive, ref } from "vue";
import { formatFreq, totalResponse } from "../biquad";
import { safePreamp } from "../chain";
import { cloneModel, type EqModel } from "../model";
import { normalise, RESPONSE_FREQS } from "./analysis";
import { autoFit, type TargetKind } from "./autofit";
import MeasureGraph, { type GraphCurve } from "./MeasureGraph.vue";

const props = defineProps<{
  /** the room and speaker without its DSP, dB on RESPONSE_FREQS */
  measured: number[];
  /** the EQ in the editor (for "on top of the current EQ") */
  current: EqModel;
}>();
const emit = defineEmits<{ apply: [model: EqModel] }>();

const KINDS: TargetKind[] = ["house", "flat", "custom"];
const kind = ref<TargetKind>("house");
const mode = ref<"new" | "add">("new");
const custom = reactive({ bass: 3, treble: -1 });

// on top of the current EQ: fit what the speaker plays with that EQ
const startingPoint = computed(() => {
  if (mode.value === "new") return props.measured;
  const eq = totalResponse(
    { ...props.current, preamp: 0, earPreamp: undefined },
    RESPONSE_FREQS,
  );
  return normalise(props.measured.map((v, i) => v + eq[i]));
});

const fit = computed(() =>
  autoFit(startingPoint.value, {
    kind: kind.value,
    bass: custom.bass,
    treble: custom.treble,
  }),
);

const curves = computed<GraphCurve[]>(() => [
  {
    key: "measured",
    label: $t("spotify.eq.measure.curve_measured"),
    db: startingPoint.value,
    class: "stroke-white/55",
    legendClass: "text-white/70",
    width: 1.5,
  },
  {
    key: "target",
    label: $t("spotify.eq.measure.curve_target"),
    db: fit.value.target,
    class: "stroke-amber-400",
    legendClass: "text-amber-400",
    dash: "5 4",
  },
  {
    key: "predicted",
    label: $t("spotify.eq.measure.curve_predicted"),
    db: fit.value.predicted,
    class: "stroke-primary",
    legendClass: "text-primary",
    width: 2.5,
  },
]);

function apply() {
  const base = cloneModel(props.current);
  const model: EqModel =
    mode.value === "new"
      ? {
          ...base,
          preamp: 0,
          earPreamp: undefined,
          graphic: undefined,
          loudness: undefined,
          bands: fit.value.bands,
        }
      : {
          ...base,
          bands: [...base.bands, ...fit.value.bands].sort(
            (a, b) => a.freq - b.freq,
          ),
        };
  model.enabled = true;
  model.autoBalance = false;
  model.preamp = safePreamp({ ...model, preamp: 0 });
  emit("apply", model);
}
</script>
