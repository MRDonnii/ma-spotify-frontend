<template>
  <div ref="wrap" class="relative w-full" :style="{ height: `${height}px` }">
    <svg
      class="absolute inset-0 size-full"
      :viewBox="`0 0 ${width} ${height}`"
      role="img"
      :aria-label="$t('spotify.eq.measure.graph_label')"
    >
      <g class="text-[10px]">
        <template v-for="f in GRID_F" :key="`f${f}`">
          <line
            :x1="xOf(f)"
            :x2="xOf(f)"
            :y1="PAD.t"
            :y2="height - PAD.b"
            class="stroke-white/8"
          />
          <text
            :x="xOf(f)"
            :y="height - 6"
            text-anchor="middle"
            class="fill-muted-foreground"
          >
            {{ f >= 1000 ? `${f / 1000}k` : f }}
          </text>
        </template>
        <template v-for="db in dbLines" :key="`d${db}`">
          <line
            :x1="PAD.l"
            :x2="width - PAD.r"
            :y1="yOf(db)"
            :y2="yOf(db)"
            :class="db === 0 ? 'stroke-white/25' : 'stroke-white/8'"
          />
          <text
            :x="PAD.l - 6"
            :y="yOf(db) + 3"
            text-anchor="end"
            class="fill-muted-foreground"
          >
            {{ db > 0 ? `+${db}` : db }}
          </text>
        </template>
      </g>
      <rect
        v-if="shadeBelow"
        :x="PAD.l"
        :y="PAD.t"
        :width="Math.max(0, xOf(shadeBelow) - PAD.l)"
        :height="height - PAD.t - PAD.b"
        class="fill-white/4"
      />
      <path
        v-for="curve in curves"
        :key="curve.key"
        :d="pathOf(curve.db)"
        class="fill-none"
        :class="curve.class"
        :stroke-width="curve.width ?? 2"
        :stroke-dasharray="curve.dash"
      />
    </svg>
    <div
      class="pointer-events-none absolute right-3 top-2 flex flex-wrap justify-end gap-3 text-xs"
    >
      <span
        v-for="curve in curves"
        :key="`l${curve.key}`"
        :class="curve.legendClass"
      >
        {{ curve.label }}
      </span>
    </div>
  </div>
</template>

<script setup lang="ts">
import { useResizeObserver } from "@vueuse/core";
import { computed, ref } from "vue";

export interface GraphCurve {
  key: string;
  label: string;
  db: number[];
  class: string;
  legendClass: string;
  width?: number;
  dash?: string;
}

const props = withDefaults(
  defineProps<{
    freqs: number[];
    curves: GraphCurve[];
    height?: number;
    /** shades what lies below a frequency (e.g. the speaker's lower limit) */
    shadeBelow?: number | null;
  }>(),
  { height: 240, shadeBelow: null },
);

const F_LO = 20;
const F_HI = 20000;
const GRID_F = [20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000];
const PAD = { l: 34, r: 10, t: 10, b: 20 };

const wrap = ref<HTMLElement>();
const width = ref(600);
useResizeObserver(wrap, (entries) => {
  width.value = Math.max(240, entries[0].contentRect.width);
});

// the range follows the curves, at least ±12 dB, in steps of 6
const range = computed(() => {
  let max = 12;
  for (const c of props.curves)
    for (const v of c.db)
      if (Number.isFinite(v)) max = Math.max(max, Math.abs(v));
  return Math.min(36, Math.ceil(max / 6) * 6);
});
const dbLines = computed(() => {
  const out: number[] = [];
  for (let db = -range.value; db <= range.value; db += 6) out.push(db);
  return out;
});

const xOf = (f: number) =>
  PAD.l +
  (Math.log(f / F_LO) / Math.log(F_HI / F_LO)) * (width.value - PAD.l - PAD.r);
const yOf = (db: number) => {
  const r = range.value;
  const v = Math.max(-r, Math.min(r, db));
  return PAD.t + ((r - v) / (2 * r)) * (props.height - PAD.t - PAD.b);
};
const pathOf = (db: number[]) =>
  db
    .map(
      (v, i) =>
        `${i ? "L" : "M"}${xOf(props.freqs[i]).toFixed(1)},${yOf(v).toFixed(1)}`,
    )
    .join("");
</script>
