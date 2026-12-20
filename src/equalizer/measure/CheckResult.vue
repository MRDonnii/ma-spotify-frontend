<template>
  <div class="flex min-w-0 flex-col gap-4">
    <div class="rounded-md bg-muted/50 p-4">
      <p class="m-0 text-2xl font-bold" data-eq-heading>{{ headline }}</p>
      <p v-if="score" class="m-0 mt-1 text-sm text-muted-foreground">
        {{
          $t("equalizer.check.detail", [
            Math.round(score.lo),
            score.hi,
            num(score.before, 1),
            num(score.after, 1),
          ])
        }}
      </p>
    </div>
    <MeasureGraph :freqs="RESPONSE_FREQS" :curves="curves" />
    <p class="m-0 text-xs text-muted-foreground">
      {{ $t("equalizer.check.help") }}
    </p>
    <p v-if="!predicted" class="m-0 text-xs text-muted-foreground">
      {{ $t("equalizer.check.no_prediction") }}
    </p>
    <p
      v-if="otherDevice"
      class="m-0 text-sm text-amber-600 dark:text-amber-400"
    >
      {{
        $t("equalizer.check.other_device", [
          before.device || $t("equalizer.compare.unknown_device"),
          actual.device,
        ])
      }}
    </p>
    <DialogFooter class="gap-2"><slot name="actions" /></DialogFooter>
  </div>
</template>

<script setup lang="ts">
import { DialogFooter } from "@/components/ui/dialog";
import { $t } from "@/plugins/i18n";
import { computed } from "vue";
import { num } from "../format";
import type { RoomMeasurement } from "../rooms/roomData";
import { normalise, RESPONSE_FREQS } from "./analysis";
import { atLevelOf, checkScore } from "./check";
import { noticeablePercent } from "./compare";
import MeasureGraph, { type GraphCurve } from "./MeasureGraph.vue";
import { correctedDb, deviceKey, type MicProfile } from "./micProfile";
import type { DspPlan } from "./session";

const props = defineProps<{
  /** the room without its correction */
  before: RoomMeasurement;
  /** the room with the correction on (its effect is in the curve) */
  actual: RoomMeasurement;
  /** what the speaker's DSP does */
  dsp: DspPlan | null;
  mics: Record<string, MicProfile>;
}>();

const start = computed(() => normalise(correctedDb(props.before, props.mics)));
const predicted = computed(() =>
  props.dsp && !props.dsp.unknown.length
    ? atLevelOf(
        start.value.map((v, i) => v + props.dsp!.db[i]),
        start.value,
      )
    : null,
);
const now = computed(() =>
  atLevelOf(
    correctedDb(props.actual, props.mics),
    predicted.value ?? start.value,
  ),
);
const score = computed(() =>
  checkScore(start.value, now.value, undefined, props.before.trusted?.[0]),
);
const headline = computed(() => {
  const s = score.value;
  if (!s) return $t("equalizer.check.no_bass");
  const places = Math.min(props.before.positions, props.actual.positions);
  if (Math.abs(s.percent) < noticeablePercent(places))
    return $t("equalizer.check.unchanged");
  return s.percent > 0
    ? $t("equalizer.check.better", [s.percent])
    : $t("equalizer.check.worse", [-s.percent]);
});
const otherDevice = computed(
  () =>
    !props.before.calibrated &&
    deviceKey(props.before.device) !== deviceKey(props.actual.device),
);

const curves = computed<GraphCurve[]>(() => [
  {
    key: "before",
    label: $t("equalizer.check.curve_before"),
    db: start.value,
    class: "stroke-muted-foreground",
    width: 1.5,
  },
  ...(predicted.value
    ? [
        {
          key: "predicted",
          label: $t("equalizer.check.curve_predicted"),
          db: predicted.value,
          class: "stroke-amber-500",
          dash: "5 4",
        },
      ]
    : []),
  {
    key: "actual",
    label: $t("equalizer.check.curve_actual"),
    db: now.value,
    class: "stroke-primary",
    width: 2.5,
  },
]);
</script>
