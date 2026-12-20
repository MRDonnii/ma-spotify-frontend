<template>
  <!-- always there: a live region that appears together with its text is not read aloud -->
  <p class="sr-only" role="status">{{ text }}</p>
</template>

<script setup lang="ts">
import { $t } from "@/plugins/i18n";
import { computed } from "vue";
import type { MeasureFlow } from "./useMeasureFlow";

const props = defineProps<{ flow: MeasureFlow }>();

/** One message, with a full stop where a title has none. */
const say = (...parts: string[]) =>
  parts.map((p) => (/[.!?…]$/.test(p) ? p : `${p}.`)).join(" ");
const wake = (state: string) => [
  $t(`equalizer.measure.wake_title_${state}`),
  $t(`equalizer.measure.wake_help_${state}`),
];
const text = computed(() => {
  const f = props.flow;
  if (f.step !== "measure") return "";
  if (f.odd !== null)
    return say(
      $t("equalizer.measure.odd_title", [f.done[f.odd].spot + 1]),
      $t("equalizer.measure.odd_help"),
    );
  if (f.wakePhase === "waking") return say(...wake("waking"));
  // nothing is said while the microphone listens: it would be measured too
  if (f.busy) return f.progress < 1 ? "" : $t("equalizer.measure.analysing");
  const parts = f.last
    ? [
        f.last.problem
          ? $t(`equalizer.measure.problem.${f.last.problem}`)
          : $t("equalizer.measure.good"),
        $t("equalizer.measure.position", [f.spot + 1, f.goal]),
      ]
    : [];
  if (f.wakePhase === "ready") parts.push(...wake("ready"));
  else if (f.wakeLapsed) parts.push(...wake("lapsed"));
  else if (f.wakeNeed === "required") parts.push(...wake("asleep"));
  return say(...parts);
});
</script>
