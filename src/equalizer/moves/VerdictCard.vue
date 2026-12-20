<template>
  <section
    class="flex flex-col gap-2 rounded-md p-3 text-sm"
    :class="sure ? 'bg-primary/10' : 'bg-muted/50'"
    aria-live="polite"
  >
    <h3 class="m-0 flex items-center gap-2 text-lg font-bold">
      <Trophy v-if="sure" class="size-5 shrink-0 text-primary" />
      <Scale v-else class="size-5 shrink-0 text-muted-foreground" />
      {{ $t(`equalizer.moves.verdict_${comparison.verdict}`, [best.n]) }}
    </h3>
    <template v-if="!sure">
      <p class="m-0">
        {{ $t(`equalizer.moves.verdict_${comparison.verdict}_text`) }}
      </p>
      <p v-if="comparison.worse.length" class="m-0 font-medium">
        {{ $t("equalizer.moves.worse", [names(comparison.worse)]) }}
      </p>
    </template>
    <template v-else>
      <p v-if="best.note" class="m-0 font-medium">{{ best.note }}</p>
      <p class="m-0 text-muted-foreground">
        {{ $t("equalizer.moves.against", [comparison.against?.n ?? 0]) }}
      </p>
      <ul class="m-0 flex list-disc flex-col gap-1 pl-5">
        <li v-for="reason in reasons" :key="reason">{{ reason }}</li>
      </ul>
      <p v-if="comparison.asGood.length" class="m-0">
        {{ $t("equalizer.moves.as_good", [names(comparison.asGood)]) }}
      </p>
    </template>
    <p
      v-if="comparison.noisy.length"
      class="m-0 flex gap-1.5 text-amber-600 dark:text-amber-400"
    >
      <TriangleAlert class="mt-0.5 size-4 shrink-0" />
      {{ $t("equalizer.moves.noisy", [names(comparison.noisy)]) }}
    </p>
    <p
      v-if="comparison.mixed"
      class="m-0 flex gap-1.5 text-amber-600 dark:text-amber-400"
    >
      <TriangleAlert class="mt-0.5 size-4 shrink-0" />
      {{ $t("equalizer.moves.mixed") }}
    </p>
  </section>
</template>

<script setup lang="ts">
import { $t } from "@/plugins/i18n";
import { Scale, TriangleAlert, Trophy } from "@lucide/vue";
import { computed } from "vue";
import { reasonText } from "./format";
import type { Try } from "./tries";
import type { Comparison } from "./verdict";

const props = defineProps<{ comparison: Comparison }>();

const sure = computed(() =>
  ["better", "stay"].includes(props.comparison.verdict),
);
const names = (tries: Try[]) =>
  tries.map((t) => $t("equalizer.moves.try", [t.n])).join(", ");
const best = computed(() => props.comparison.best);
const reasons = computed(() => {
  const { reasons: list } = props.comparison;
  const texts = list.map(reasonText);
  // only drawbacks would be no answer to why it is best
  return list.some((r) => !r.kind.startsWith("but_"))
    ? texts
    : [$t("equalizer.moves.reason_overall"), ...texts];
});
</script>
