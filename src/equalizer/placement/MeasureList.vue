<template>
  <section
    class="flex flex-col gap-3 rounded-lg border bg-card p-4 max-[600px]:p-3"
  >
    <h2 class="m-0 text-lg font-bold">{{ pt("measures.title") }}</h2>
    <p
      v-if="allGood"
      class="m-0 flex items-center gap-2 rounded-md bg-emerald-600/10 p-3 text-sm font-medium"
    >
      <CircleCheck class="size-5 shrink-0 text-emerald-600" />
      {{ pt("measures.all_good") }}
    </p>
    <ul class="m-0 flex list-none flex-col divide-y divide-border p-0">
      <li v-for="r in rows" :key="r.id" class="flex gap-3 py-2.5">
        <StatusIcon :status="r.measure.status" class="mt-0.5 size-5" />
        <div class="min-w-0 flex-1">
          <div class="flex items-baseline justify-between gap-3">
            <span class="text-sm">{{ titleText(r.measure, r.both) }}</span>
            <span
              v-if="r.measure.key !== 'level'"
              class="shrink-0 font-semibold tabular-nums"
              >{{ valueText(r.measure) }}</span
            >
          </div>
          <p
            class="m-0 text-sm font-medium"
            :class="STATUS_CLASS[r.measure.status]"
          >
            {{ adviceText(r.measure) }}
          </p>
          <p
            v-if="r.measure.range || r.measure.noMakerNumber"
            class="m-0 mt-0.5 text-xs text-muted-foreground"
          >
            {{ sourceOf(r.measure) }}
          </p>
        </div>
      </li>
    </ul>
  </section>
</template>

<script setup lang="ts">
import { CircleCheck } from "@lucide/vue";
import { computed } from "vue";
import type { Measure } from "./layout";
import {
  adviceText,
  measureRows,
  STATUS_CLASS,
  titleText,
  valueText,
} from "./sentences";
import StatusIcon from "./StatusIcon.vue";
import { pt } from "./text";

const props = defineProps<{ measures: Measure[] }>();
const rows = computed(() => measureRows(props.measures));
const allGood = computed(() =>
  props.measures.every((m) => m.status === "ok" || m.status === "free"),
);

/** the range, and who says so */
function sourceOf(m: Measure): string {
  const from =
    m.key === "toe" && m.from === "maker"
      ? pt("from.torch")
      : m.from === "maker" && m.range?.ideal
        ? pt("from.maker_ideal", [m.range.ideal])
        : pt(`from.${m.noMakerNumber ? "no_number" : m.from}`);
  if (!m.range || m.key === "balance") return from;
  const unit = m.unit === "deg" ? "°" : " cm";
  const { min, max } = m.range;
  const range =
    max === null
      ? pt("range.from", [`${min}${unit}`])
      : pt("range.between", [min, `${max}${unit}`]);
  return `${range}. ${from}`;
}
</script>
