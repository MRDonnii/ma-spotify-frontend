<template>
  <div class="flex min-w-0 flex-col gap-4">
    <slot name="before" />
    <p
      v-if="measurement.trust"
      data-eq-heading
      class="m-0 flex gap-2 text-sm"
      :class="
        measurement.trust === 'good'
          ? 'text-primary'
          : 'text-amber-600 dark:text-amber-400'
      "
    >
      <Check v-if="measurement.trust === 'good'" class="size-5 shrink-0" />
      <TriangleAlert v-else class="size-5 shrink-0" />
      {{ $t(`equalizer.measure.trust_${trustText}`) }}
    </p>
    <MeasureGraph
      :freqs="RESPONSE_FREQS"
      :curves="curves"
      :shade-below="fit.lowerLimit"
      :limit-at="range === 'full' ? null : FIT_RANGES[range]"
      :limit-label="$t('equalizer.measure.limit_label')"
      :trusted="measurement.trusted"
    />
    <p class="m-0 text-xs text-muted-foreground">
      {{
        $t(
          trust === "phone"
            ? "equalizer.measure.result_help_phone"
            : "equalizer.measure.result_help",
          [Math.round(fit.lowerLimit)],
        )
      }}
      <template v-if="fit.protect">
        {{ $t("equalizer.measure.protect", [fit.protect.freq]) }}
      </template>
      <template v-if="fit.uneven">
        {{ $t("equalizer.measure.uneven_at", [formatFreq(fit.uneven)]) }}
      </template>
      <template v-if="fit.hole">
        {{ $t("equalizer.measure.hole", [formatFreq(fit.hole)]) }}
      </template>
    </p>
    <EqHelp :topics="['curve', 'good']" />
    <RoomSound
      v-if="measurement.decay"
      :player-id="playerId"
      :decay="measurement.decay"
    />

    <div class="flex flex-col gap-1">
      <label class="flex flex-col gap-1 text-sm">
        {{ $t("equalizer.measure.range") }}
        <NativeSelect v-model="range" class="h-9 text-sm">
          <NativeSelectOption v-for="r in RANGES" :key="r" :value="r">
            {{ $t(`equalizer.measure.range_${r}`) }}
          </NativeSelectOption>
        </NativeSelect>
      </label>
      <p class="m-0 text-xs text-muted-foreground">
        {{ $t(`equalizer.measure.range_why_${trust}`) }}
      </p>
    </div>
    <div>
      <label class="flex flex-col gap-1 text-sm">
        {{ $t("equalizer.measure.target") }}
        <NativeSelect v-model="kind" class="h-9 text-sm">
          <NativeSelectOption v-for="k in KINDS" :key="k" :value="k">
            {{
              k === "taste"
                ? $t("equalizer.taste.target")
                : $t(`equalizer.measure.target_${k}`)
            }}
          </NativeSelectOption>
        </NativeSelect>
      </label>
      <p v-if="taste" class="m-0 mt-1 text-xs text-muted-foreground">
        {{ $t("equalizer.taste.target_help", [sayTaste(taste, say)]) }}
      </p>
    </div>
    <div v-if="kind === 'custom'" class="grid gap-3 sm:grid-cols-2">
      <div v-for="key in ['bass', 'treble'] as const" :key="key">
        <div class="mb-1 flex justify-between text-xs text-muted-foreground">
          <span>{{ $t(`equalizer.measure.custom_${key}`) }}</span>
          <span>{{ num(custom[key], 1, true) }} dB</span>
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

    <div class="rounded-md bg-muted/50 p-3 text-sm">
      <p class="m-0 font-semibold">
        {{ $t("equalizer.measure.bands_found", [fit.bands.length]) }}
      </p>
      <MoreDetails v-if="fit.bands.length">
        <ul class="m-0 flex flex-wrap gap-x-4 gap-y-1 p-0">
          <li v-for="b in fit.bands" :key="b.id" class="list-none tabular-nums">
            {{ formatFreq(b.freq) }} {{ num(b.gain, 1, true) }} dB Q
            {{ num(b.q, 1) }}
          </li>
        </ul>
      </MoreDetails>
    </div>

    <DialogFooter class="gap-2">
      <slot name="actions" />
      <Button
        class="eq-big"
        :disabled="!fit.bands.length || applying"
        @click="apply"
      >
        <Spinner v-if="applying" class="size-4" />
        <Check v-else class="size-4" />
        {{ $t("equalizer.room.use", [roomName]) }}
      </Button>
    </DialogFooter>
  </div>
</template>

<script setup lang="ts">
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import { Spinner } from "@/components/ui/spinner";
import { Slider } from "@/components/ui/slider";
import { $t } from "@/plugins/i18n";
import { Check, TriangleAlert } from "@lucide/vue";
import { computed, defineAsyncComponent, reactive, ref } from "vue";
import EqHelp from "../EqHelp.vue";
import { formatFreq, num } from "../format";
import type { EqModel } from "../model";
import { RESPONSE_FREQS } from "./analysis";
import type { RoomMeasurement } from "../rooms/roomData";
import { withTaste } from "../taste/layer";
import { fitWithTaste, sayTaste } from "../taste/onRoom";
import { useTaste } from "../taste/useTaste";
import {
  autoFit,
  defaultRange,
  FIT_RANGES,
  lowerLimit,
  measuredEq,
  type FitRange,
  defaultTarget,
  type TargetKind,
} from "./autofit";
import { correctedDb, profileFor, type MicProfile } from "./micProfile";
import { speakerLowestHz } from "../placement/usePlacements";
import { spreadOnGrid, WIDE_FROM } from "./positions";
import MoreDetails from "./MoreDetails.vue";
import MeasureGraph, { type GraphCurve } from "./MeasureGraph.vue";

// the speaker catalogue comes along with it
const RoomSound = defineAsyncComponent(() =>
  import("../placement").then((m) => m.RoomSound),
);

const props = defineProps<{
  measurement: RoomMeasurement;
  mics: Record<string, MicProfile>;
  /** the only speaker the correction is for */
  playerId: string;
  roomName: string;
  applying: boolean;
}>();
const emit = defineEmits<{ apply: [model: EqModel] }>();

// the microphone's own deviation is taken out when it is known
const measured = computed(() => correctedDb(props.measurement, props.mics));
const trust = computed(() =>
  props.measurement.calibrated
    ? "calibrated"
    : profileFor(props.measurement, props.mics)
      ? "profile"
      : "phone",
);
/** several seats differ by nature; advice to stay close would be wrong */
const trustText = computed(() =>
  props.measurement.trust === "uneven" &&
  props.measurement.positions >= WIDE_FROM
    ? "uneven_wide"
    : props.measurement.trust,
);
const RANGES = Object.keys(FIT_RANGES) as FitRange[];
const range = ref<FitRange>(
  props.measurement.range ?? defaultRange(trust.value !== "phone"),
);

// "my taste" only when the user has one, and only when it is chosen here
const { saved } = useTaste();
const KINDS = computed<(TargetKind | "taste")[]>(() => [
  "house",
  "car",
  "flat",
  ...(saved.value ? (["taste"] as const) : []),
  "custom",
]);
const kind = ref<TargetKind | "taste">(
  defaultTarget(props.measurement.decay?.seconds),
);
const taste = computed(() =>
  kind.value === "taste" ? saved.value?.taste : undefined,
);
const reach = computed(() => {
  const raw = Math.round(lowerLimit(measured.value));
  return trust.value === "phone"
    ? (speakerLowestHz(props.playerId) ?? Math.min(60, raw))
    : raw;
});
const say = (key: string, args: string[] = []) => $t(key, args);
const custom = reactive({ bass: 3, treble: -1 });

const corrected = computed(() =>
  autoFit(measured.value, {
    kind: kind.value === "taste" ? "house" : kind.value,
    bass: custom.bass,
    treble: custom.treble,
    maxHz: FIT_RANGES[range.value],
    trusted: props.measurement.trusted,
    knownMic: trust.value !== "phone",
    speakerLowestHz: speakerLowestHz(props.playerId),
    spread: props.measurement.spread && spreadOnGrid(props.measurement.spread),
  }),
);
const fit = computed(() =>
  taste.value
    ? fitWithTaste(corrected.value, taste.value, reach.value)
    : corrected.value,
);

const curves = computed<GraphCurve[]>(() => [
  {
    key: "measured",
    label: $t("equalizer.measure.curve_measured"),
    db: measured.value,
    class: "stroke-muted-foreground",
    width: 1.5,
  },
  {
    key: "target",
    label: $t("equalizer.measure.curve_target"),
    db: fit.value.target,
    class: "stroke-amber-500",
    dash: "5 4",
  },
  {
    key: "predicted",
    label: $t("equalizer.measure.curve_predicted"),
    db: fit.value.predicted,
    class: "stroke-primary",
    width: 2.5,
  },
]);

/** The whole EQ of the new version: what this measurement gives and nothing else. */
const apply = () =>
  emit(
    "apply",
    withTaste(measuredEq(fit.value, props.playerId), taste.value, reach.value),
  );
</script>
