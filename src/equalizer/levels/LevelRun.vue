<template>
  <div class="flex min-w-0 flex-col gap-4">
    <ol
      class="m-0 flex list-none gap-2 p-0"
      :aria-label="$t('equalizer.measure.positions')"
    >
      <li
        v-for="n in PLACES"
        :key="n"
        class="h-2 flex-1 rounded-full"
        :class="
          n <= flow.done.length
            ? 'bg-primary'
            : n === flow.done.length + 1
              ? 'bg-primary/40'
              : 'bg-muted'
        "
      ></li>
    </ol>
    <p class="m-0 text-2xl font-bold sm:text-xl">
      {{
        $t("equalizer.measure.position", [
          Math.min(PLACES, flow.done.length + 1),
          PLACES,
        ])
      }}
    </p>
    <p class="m-0 text-lg text-muted-foreground sm:text-base">
      {{
        flow.done.length
          ? $t("equalizer.levels.place_second")
          : $t("equalizer.levels.place_first")
      }}
    </p>

    <!-- a speaker that chimes when playback starts is woken first -->
    <div
      v-if="flow.wakeNeed === 'required' || woken"
      class="flex items-center gap-3 rounded-md border p-3"
      :class="{ 'border-primary/50': flow.wakePhase === 'ready' }"
    >
      <div class="min-w-0 flex-1">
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
      class="min-h-11 self-start text-left text-sm text-muted-foreground underline"
      @click="flow.wake()"
    >
      {{ $t("equalizer.measure.wake_optional") }}
    </button>

    <MeterBar :level="flow.level" :idle="!flow.busy" />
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
    <p
      v-else-if="problem"
      class="m-0 rounded-md bg-amber-500/10 p-3 text-sm"
      role="alert"
    >
      {{ problem }}
    </p>
    <p v-else class="m-0 text-sm text-muted-foreground">
      {{ $t("equalizer.levels.run_help", [flow.volume]) }}
    </p>

    <DialogFooter class="gap-2">
      <Button variant="ghost" :disabled="flow.busy" @click="flow.back()">{{
        $t("equalizer.measure.back")
      }}</Button>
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
          problem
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
import MeterBar from "../measure/MeterBar.vue";
import { PLACES, type LevelCheckFlow } from "./useLevelCheck";

const flow = defineModel<LevelCheckFlow>("flow", { required: true });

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
/** The volume is the same in every room, so "turn it up" here means a new round. */
const VOLUME_PROBLEMS = ["clipped", "too_quiet"];
const problem = computed(() => {
  if (flow.value.moved) return $t("equalizer.levels.volume_moved");
  const key = flow.value.last?.problem;
  if (!key) return "";
  return VOLUME_PROBLEMS.includes(key)
    ? $t(`equalizer.levels.problem_${key}`)
    : $t(`equalizer.measure.problem.${key}`);
});
</script>
