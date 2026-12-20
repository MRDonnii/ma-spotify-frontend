<template>
  <div class="flex min-w-0 flex-col gap-4">
    <p
      v-if="moves.moves.elsewhere && comparison"
      class="m-0 flex gap-1.5 text-sm text-amber-600 dark:text-amber-400"
    >
      <TriangleAlert class="mt-0.5 size-4 shrink-0" />
      {{ $t("equalizer.moves.elsewhere") }}
    </p>

    <section
      v-if="!comparison"
      class="flex flex-col gap-3 rounded-md bg-muted/50 p-3 text-sm"
    >
      <h3 class="m-0 text-base font-bold">{{ $t("equalizer.moves.steps") }}</h3>
      <ol class="m-0 flex list-decimal flex-col gap-1.5 pl-5">
        <li v-for="n in STEPS" :key="n">
          {{ $t(`equalizer.moves.step_${n}`) }}
        </li>
      </ol>
      <p class="m-0 text-muted-foreground">
        {{ $t("equalizer.moves.eq_will_be_off") }}
      </p>
    </section>

    <template v-else>
      <VerdictCard :comparison="comparison" />
      <p v-if="held" class="m-0 text-sm text-muted-foreground">
        {{ $t("equalizer.moves.eq_off") }}
      </p>
      <NextTry v-if="!moves.moves.elsewhere" v-model:moves="moves" />
      <section class="min-w-0">
        <h3 class="m-0 mb-2 text-base font-bold">
          {{ $t("equalizer.moves.graph") }}
        </h3>
        <MeasureGraph
          :freqs="RESPONSE_FREQS"
          :curves="curves"
          :top="GRAPH_TOP_HZ"
          :height="220"
        />
      </section>
      <section class="flex min-w-0 flex-col gap-2">
        <div class="flex items-center gap-2">
          <h3 class="m-0 flex-1 text-base font-bold">
            {{ $t("equalizer.moves.tries") }}
          </h3>
          <Button
            v-if="!moves.moves.elsewhere"
            variant="ghost"
            size="sm"
            @click="asking = true"
            >{{ $t("equalizer.moves.start_over") }}</Button
          >
        </div>
        <ul class="m-0 grid gap-2 p-0 sm:grid-cols-2">
          <TryCard
            v-for="t in newestFirst"
            :key="t.id"
            :item="t"
            :figures="comparison.figures[t.id]"
            :best="sure && t.id === comparison.best.id"
            :now="t.id === moves.standing?.id"
            :disabled="moves.opening || !!moves.moves.elsewhere"
            @rename="moves.rename(t.id, $event)"
            @remove="moves.remove(t.id)"
            @choose="choose(t)"
          />
        </ul>
      </section>
    </template>

    <p
      v-if="!moves.here"
      class="m-0 flex items-center gap-2 text-sm text-amber-600 dark:text-amber-400"
      role="status"
    >
      <Spinner class="size-4 shrink-0" />
      {{ $t("equalizer.moves.offline", [roomName]) }}
    </p>
    <!-- in view also where the dialog is not a full screen (equalizer.css sees to that one) -->
    <DialogFooter
      class="gap-2 sm:sticky sm:-bottom-6 sm:z-[5] sm:-mx-6 sm:-mb-6 sm:border-t sm:bg-background sm:px-6 sm:py-4"
    >
      <Button
        v-if="moves.moves.elsewhere && comparison"
        class="eq-big"
        @click="asking = true"
        >{{ $t("equalizer.moves.start_over") }}</Button
      >
      <template v-else>
        <Button
          v-if="comparison && sure"
          variant="secondary"
          :disabled="moves.opening"
          @click="choose(comparison.best)"
          >{{ $t("equalizer.moves.make_eq_best", [comparison.best.n]) }}</Button
        >
        <Button
          class="eq-big"
          :disabled="moves.opening || !moves.here"
          @click="moves.measure()"
        >
          <Spinner v-if="moves.opening" class="size-4" />
          <AudioLines v-else class="size-4" />
          {{
            comparison
              ? $t("equalizer.moves.measure_next")
              : $t("equalizer.moves.measure_first")
          }}
        </Button>
      </template>
    </DialogFooter>

    <AlertDialog v-model:open="asking">
      <AlertDialogContent class="eq-touch">
        <AlertDialogHeader>
          <AlertDialogTitle>{{
            $t("equalizer.moves.start_over_title")
          }}</AlertDialogTitle>
          <AlertDialogDescription>{{
            $t("equalizer.moves.start_over_text")
          }}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{{ $t("cancel") }}</AlertDialogCancel>
          <AlertDialogAction @click="moves.startOver()">{{
            $t("equalizer.moves.start_over")
          }}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </div>
</template>

<script setup lang="ts">
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import { $t } from "@/plugins/i18n";
import { AudioLines, TriangleAlert } from "@lucide/vue";
import { computed, ref } from "vue";
import { RESPONSE_FREQS } from "../measure/analysis";
import MeasureGraph, { type GraphCurve } from "../measure/MeasureGraph.vue";
import { correctedDb, type MicProfile } from "../measure/micProfile";
import NextTry from "./NextTry.vue";
import type { Try } from "./tries";
import TryCard from "./TryCard.vue";
import type { ChosenTry, MovesFlow } from "./useMoves";
import VerdictCard from "./VerdictCard.vue";

const props = defineProps<{
  roomName: string;
  mics: Record<string, MicProfile>;
  /** the speaker's EQ is off and waits to be put back */
  held: boolean;
}>();
const emit = defineEmits<{ chosen: [chosen: ChosenTry] }>();
const moves = defineModel<MovesFlow>("moves", { required: true });

const STEPS = [1, 2, 3];
const GRAPH_TOP_HZ = 500;
const asking = ref(false);

const comparison = computed(() => moves.value.comparison);
const sure = computed(() =>
  ["better", "stay"].includes(comparison.value?.verdict ?? ""),
);
const newestFirst = computed(() => [...moves.value.tries].reverse());

/** where it began, the best and the latest: more than that cannot be told apart */
const curves = computed<GraphCurve[]>(() => {
  const { tries, latest } = moves.value;
  const best = sure.value ? comparison.value?.best : undefined;
  const styles: [
    Try | null | undefined,
    Omit<GraphCurve, "key" | "label" | "db">,
  ][] = [
    [best, { class: "stroke-primary", width: 2.5 }],
    [latest, { class: "stroke-amber-500" }],
    [tries[0], { class: "stroke-foreground/60", dash: "5 4" }],
  ];
  const seen = new Set<string>();
  return styles
    .flatMap(([t, style]) => {
      if (!t || seen.has(t.id)) return [];
      seen.add(t.id);
      return [
        {
          key: t.id,
          label: [$t("equalizer.moves.try", [t.n]), t.note]
            .filter(Boolean)
            .join(" · "),
          db: correctedDb(t.measurement, props.mics),
          ...style,
        },
      ];
    })
    .reverse();
});

async function choose(t: Try) {
  await moves.value.choose(t);
  if (moves.value.chosen) emit("chosen", moves.value.chosen);
}
</script>
