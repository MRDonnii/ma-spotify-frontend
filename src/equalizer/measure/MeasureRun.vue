<template>
  <!-- one position does not fit the others -->
  <div v-if="flow.odd !== null" class="flex min-w-0 flex-col gap-4">
    <div class="rounded-md bg-amber-500/10 p-3 text-sm">
      <p
        class="m-0 font-semibold text-amber-600 dark:text-amber-400"
        data-eq-heading
      >
        {{ $t("equalizer.measure.odd_title", [flow.done[flow.odd].spot + 1]) }}
      </p>
      <p class="m-0 mt-1">{{ $t("equalizer.measure.odd_help") }}</p>
    </div>
    <DialogFooter class="gap-2">
      <Button
        variant="secondary"
        :disabled="flow.busy"
        @click="flow.finish(true)"
        >{{ $t("equalizer.measure.odd_keep") }}</Button
      >
      <Button :disabled="flow.busy" @click="flow.dropOdd()">{{
        $t("equalizer.measure.odd_again")
      }}</Button>
    </DialogFooter>
  </div>
  <div v-else class="flex min-w-0 flex-col gap-4">
    <ol
      class="m-0 flex list-none gap-1.5 p-0"
      :aria-label="$t('equalizer.measure.positions')"
    >
      <li
        v-for="n in flow.goal"
        :key="n"
        class="h-2 flex-1 rounded-full"
        :class="
          flow.done.some((d) => d.spot === n - 1)
            ? 'bg-primary'
            : n === flow.spot + 1
              ? 'bg-primary/40'
              : 'bg-muted'
        "
      ></li>
    </ol>
    <p
      class="m-0 text-2xl font-bold sm:text-xl"
      data-eq-heading
      aria-describedby="eq-where"
    >
      {{ $t("equalizer.measure.position", [flow.spot + 1, flow.goal]) }}
    </p>
    <p
      id="eq-where"
      class="m-0 text-lg text-muted-foreground sm:text-base"
      aria-live="polite"
    >
      {{ where }}
    </p>
    <!-- a drawing of the room with the place marked -->
    <slot name="spot" :index="flow.spot" :spot="spots?.[flow.spot] ?? null" />

    <!-- a speaker that chimes when playback starts is woken first -->
    <div
      v-if="flow.wakeNeed === 'required' || woken"
      class="flex flex-wrap items-center gap-3 rounded-md border p-3"
      :class="{ 'border-primary/50': flow.wakePhase === 'ready' }"
    >
      <div class="min-w-48 flex-1 text-sm">
        <p class="m-0 text-base font-semibold">
          {{ $t(`equalizer.measure.wake_title_${wakeState}`) }}
        </p>
        <p class="m-0 mt-0.5 text-sm text-muted-foreground">
          {{ $t(`equalizer.measure.wake_help_${wakeState}`) }}
        </p>
      </div>
      <Check
        v-if="flow.wakePhase === 'ready'"
        class="size-6 shrink-0 text-primary"
      />
      <Spinner
        v-else-if="flow.wakePhase === 'waking'"
        class="size-6 shrink-0"
      />
    </div>
    <button
      v-else-if="flow.wakeNeed === 'optional' && !flow.busy"
      type="button"
      class="self-start text-left text-xs text-muted-foreground underline"
      @click="flow.wake()"
    >
      {{ $t("equalizer.measure.wake_optional") }}
    </button>

    <p
      v-if="flow.trouble"
      role="alert"
      class="m-0 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm"
    >
      {{ flow.trouble }}
    </p>
    <MicTrouble
      v-if="flow.micFailed"
      :problem="flow.micFailed.problem"
      :detail="flow.micFailed.detail"
    />
    <MeterBar v-if="flow.mic" :level="flow.level" :idle="!flow.busy" />
    <SpeakerVolume :player-id="playerId" :disabled="flow.busy" />
    <template v-if="flow.busy && flow.wakePhase !== 'waking'">
      <Progress :model-value="flow.progress * 100" />
      <p class="m-0 text-sm text-muted-foreground">
        {{
          flow.progress < 1
            ? $t("equalizer.measure.recording")
            : $t("equalizer.measure.analysing")
        }}
      </p>
    </template>
    <div
      v-if="flow.last && !flow.busy"
      class="rounded-md p-3 text-sm"
      :class="flow.last.problem ? 'bg-amber-500/10' : 'bg-primary/10'"
    >
      <p
        class="m-0 font-semibold"
        :class="
          flow.last.problem
            ? 'text-amber-600 dark:text-amber-400'
            : 'text-primary'
        "
      >
        {{
          flow.last.problem
            ? $t(`equalizer.measure.problem.${flow.last.problem}`)
            : $t("equalizer.measure.good")
        }}
      </p>
      <MoreDetails class="mt-1">
        {{
          $t("equalizer.measure.quality", [
            num(flow.last.snrDb),
            num(flow.last.check.peakDb, 1),
            num(flow.last.delayS, 1),
          ])
        }}
      </MoreDetails>
    </div>
    <ul v-if="flow.done.length" class="m-0 flex flex-wrap gap-2 p-0">
      <li
        v-for="(a, i) in flow.done"
        :key="i"
        class="flex list-none items-center gap-1 rounded-full bg-muted px-2.5 py-0.5 text-xs"
      >
        <Check class="size-3 text-primary" />{{ a.spot + 1 }}
      </li>
    </ul>
    <DialogFooter class="gap-2">
      <Button variant="ghost" :disabled="flow.busy" @click="flow.back()">{{
        $t("equalizer.measure.back")
      }}</Button>
      <Button
        v-if="flow.done.length"
        variant="secondary"
        :disabled="flow.busy"
        @click="flow.finish()"
      >
        {{ $t("equalizer.measure.finish", [flow.done.length]) }}
      </Button>
      <!-- one big button: wake the speaker first when it needs it, then measure -->
      <Button
        v-if="flow.stoppable"
        class="eq-big"
        variant="destructive"
        @click="flow.stop()"
      >
        <Square class="size-5" />
        {{ $t("equalizer.measure.stop") }}
      </Button>
      <Button
        v-else-if="wakeFirst"
        class="eq-big"
        :disabled="flow.busy"
        @click="flow.wake()"
      >
        <Spinner v-if="flow.wakePhase === 'waking'" class="size-5" />
        <BellRing v-else class="size-5" />
        {{ $t("equalizer.measure.wake") }}
      </Button>
      <Button
        v-else
        class="eq-big"
        :disabled="!flow.canMeasure"
        @click="flow.measureNext()"
      >
        <Spinner v-if="flow.busy" class="size-5" />
        <AudioLines v-else class="size-5" />
        {{
          flow.last?.problem
            ? $t("equalizer.measure.again")
            : $t("equalizer.measure.measure")
        }}
      </Button>
    </DialogFooter>
  </div>
</template>

<script setup lang="ts">
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import { Progress } from "@/components/ui/progress";
import { Spinner } from "@/components/ui/spinner";
import { $t } from "@/plugins/i18n";
import { AudioLines, BellRing, Check, Square } from "@lucide/vue";
import { computed } from "vue";
import MicTrouble from "./MicTrouble.vue";
import SpeakerVolume from "./SpeakerVolume.vue";
import { num } from "../format";
import MeterBar from "./MeterBar.vue";
import MoreDetails from "./MoreDetails.vue";
import { GENERAL_SPOTS, type Spot } from "./positions";
import type { MeasureFlow } from "./useMeasureFlow";

const props = defineProps<{
  playerId: string;
  /** places chosen for this room, in order; general advice without */
  spots?: Spot[];
}>();
defineSlots<{
  spot?: (slot: { index: number; spot: Spot | null }) => unknown;
}>();
const flow = defineModel<MeasureFlow>("flow", { required: true });

const where = computed(() => {
  const n = flow.value.spot;
  return (
    props.spots?.[n]?.text ||
    (n < GENERAL_SPOTS
      ? $t(`equalizer.measure.spot.${n + 1}`)
      : $t("equalizer.measure.spot.more"))
  );
});

const woken = computed(
  () => flow.value.wakePhase !== "asleep" || flow.value.wakeLapsed,
);
const wakeFirst = computed(
  () =>
    (flow.value.wakeNeed === "required" || woken.value) &&
    flow.value.wakePhase !== "ready",
);
const wakeState = computed(() =>
  flow.value.wakePhase === "asleep" && flow.value.wakeLapsed
    ? "lapsed"
    : flow.value.wakePhase,
);
</script>
