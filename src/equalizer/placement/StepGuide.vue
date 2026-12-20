<template>
  <section
    class="flex flex-col gap-3 rounded-lg border bg-card p-4 max-[600px]:p-3"
  >
    <div class="flex items-center justify-between gap-3">
      <h2 class="m-0 text-lg font-bold">{{ pt("steps.title") }}</h2>
      <span class="text-sm tabular-nums text-muted-foreground">{{
        pt("steps.count", [doneCount, steps.length])
      }}</span>
    </div>
    <div class="flex gap-1.5" role="group" :aria-label="pt('steps.title')">
      <button
        v-for="(s, i) in steps"
        :key="i"
        type="button"
        class="group flex h-11 flex-1 items-center border-0 bg-transparent p-0 outline-none"
        :aria-label="pt('steps.go', [i + 1])"
        :aria-current="i === at ? 'step' : undefined"
        @click="go(i)"
      >
        <span
          class="flex h-7 w-full items-center justify-center rounded-full text-xs font-bold transition-colors group-focus-visible:ring-3 group-focus-visible:ring-ring/50"
          :class="
            done.includes(i)
              ? i === at
                ? 'bg-emerald-600 text-white ring-2 ring-emerald-600/40 ring-offset-2 ring-offset-card'
                : 'bg-emerald-600 text-white'
              : i === at
                ? 'bg-primary text-primary-foreground'
                : 'bg-muted text-muted-foreground'
          "
        >
          <Check v-if="done.includes(i)" class="size-4" />
          <template v-else>{{ i + 1 }}</template>
        </span>
      </button>
    </div>

    <div v-if="step" class="flex min-h-24 flex-col gap-2" aria-live="polite">
      <p class="m-0 text-base leading-relaxed">{{ inLanguage(step) }}</p>
      <p
        v-for="r in about"
        :key="r.id"
        class="m-0 flex items-start gap-1.5 text-sm"
        :class="STATUS_CLASS[r.measure.status]"
      >
        <StatusIcon :status="r.measure.status" class="mt-0.5" />
        {{ titleText(r.measure, r.both) }}: {{ valueText(r.measure) }}.
        {{ adviceText(r.measure) }}
      </p>
    </div>
    <TorchCheck
      v-if="step?.focus === 'toe' && torch"
      :spread="torch.spread"
      :angles="torch.angles"
    />

    <div class="flex flex-wrap gap-2">
      <Button
        :variant="done.includes(at) ? 'secondary' : 'default'"
        class="flex-1"
        @click="tick"
      >
        <RotateCcw v-if="done.includes(at)" class="size-4" />
        <Check v-else class="size-4" />
        {{ pt(done.includes(at) ? "steps.undo" : "steps.done") }}
      </Button>
      <Button
        variant="ghost"
        size="icon"
        :disabled="at === 0"
        :aria-label="pt('steps.previous')"
        @click="go(at - 1)"
      >
        <ChevronLeft class="size-5" />
      </Button>
      <Button
        variant="ghost"
        size="icon"
        :disabled="at >= steps.length - 1"
        :aria-label="pt('steps.next')"
        @click="go(at + 1)"
      >
        <ChevronRight class="size-5" />
      </Button>
    </div>
    <p
      v-if="doneCount === steps.length"
      class="m-0 flex items-start gap-2 rounded-md bg-emerald-600/10 p-3 text-sm"
    >
      <PartyPopper class="mt-0.5 size-4 shrink-0 text-emerald-600" />
      {{ pt("steps.all_done") }}
    </p>
  </section>
</template>

<script setup lang="ts">
// One step at a time, so the drawing above it stays in view on a phone; it lights up what
// the step is about. Claude AI, 2026-12-20.
import { Button } from "@/components/ui/button";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  PartyPopper,
  RotateCcw,
} from "@lucide/vue";
import { computed, onBeforeUnmount, ref, watch } from "vue";
import type { SpeakerStep, StepFocus } from "./catalogue";
import type { Measure, MeasureKey } from "./layout";
import {
  adviceText,
  measureRows,
  STATUS_CLASS,
  titleText,
  valueText,
} from "./sentences";
import StatusIcon from "./StatusIcon.vue";
import { inLanguage, pt } from "./text";
import TorchCheck from "./TorchCheck.vue";

const props = defineProps<{
  steps: SpeakerStep[];
  done: number[];
  measures: Measure[];
  torch: { spread: number; angles: number[] } | null;
}>();
const emit = defineEmits<{
  tick: [index: number];
  /** a step was opened: the drawing shows what it is about */
  open: [];
}>();
const focus = defineModel<StepFocus | null>("focus", { required: true });

const at = ref(
  Math.max(
    props.steps.findIndex((_, i) => !props.done.includes(i)),
    0,
  ),
);
const step = computed(() => props.steps[at.value]);
const doneCount = computed(
  () => props.steps.filter((_, i) => props.done.includes(i)).length,
);
function go(i: number) {
  at.value = i;
  focus.value = step.value?.focus ?? null;
  emit("open");
}
watch(
  () => props.steps,
  () => (at.value = 0),
);
onBeforeUnmount(() => (focus.value = null));

function tick() {
  const ticked = props.done.includes(at.value);
  emit("tick", at.value);
  if (!ticked && at.value < props.steps.length - 1) go(at.value + 1);
}

/** what the drawing says about this step */
const ABOUT: Partial<Record<StepFocus, MeasureKey[]>> = {
  walls: ["rear", "side"],
  rear: ["rear"],
  side: ["side"],
  around: ["rear", "side"],
  corner: ["side"],
  between: ["between"],
  seat: ["seat", "balance"],
  toe: ["toe"],
  level: ["level"],
  height: ["height"],
};
const about = computed(() => {
  const keys = ABOUT[step.value?.focus ?? "free"] ?? [];
  return measureRows(
    props.measures.filter((m) => keys.includes(m.key) && m.status !== "free"),
  );
});
</script>
