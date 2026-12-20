<template>
  <div>
    <ul class="m-0 mb-1 flex flex-wrap gap-x-4 gap-y-1 p-0 text-xs">
      <li
        v-for="curve in curves"
        :key="`l${curve.key}`"
        class="flex list-none items-center gap-1.5"
      >
        <svg width="18" height="6" aria-hidden="true">
          <line
            x1="0"
            x2="18"
            y1="3"
            y2="3"
            :class="curve.class"
            :stroke-width="curve.width ?? 2"
            :stroke-dasharray="curve.dash"
          />
        </svg>
        {{ curve.label }}
      </li>
    </ul>
    <div ref="wrap" class="relative w-full" :style="{ height: `${height}px` }">
      <svg
        class="absolute inset-0 size-full"
        :viewBox="`0 0 ${width} ${height}`"
        role="img"
        :aria-label="$t('equalizer.measure.graph_label')"
      >
        <mask v-if="trusted" :id="maskId">
          <rect width="100%" height="100%" fill="#fff" fill-opacity="0.25" />
          <rect
            :x="xOf(trusted[0])"
            :width="Math.max(0, xOf(trusted[1]) - xOf(trusted[0]))"
            height="100%"
            fill="#fff"
          />
        </mask>
        <g class="text-[10px]">
          <template v-for="f in gridF" :key="`f${f}`">
            <line
              :x1="xOf(f)"
              :x2="xOf(f)"
              :y1="PAD.t"
              :y2="height - PAD.b"
              class="stroke-foreground/10"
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
              :class="
                db === 0 ? 'stroke-foreground/30' : 'stroke-foreground/10'
              "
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
          class="fill-foreground/5"
        />
        <!-- above the limit nothing is corrected -->
        <template v-if="limitAt">
          <rect
            :x="xOf(limitAt)"
            :y="PAD.t"
            :width="Math.max(0, width - PAD.r - xOf(limitAt))"
            :height="height - PAD.t - PAD.b"
            class="fill-foreground/5"
          />
          <line
            :x1="xOf(limitAt)"
            :x2="xOf(limitAt)"
            :y1="PAD.t"
            :y2="height - PAD.b"
            stroke-dasharray="3 3"
            class="stroke-foreground/50"
          />
          <text
            :x="xOf(limitAt) + 6"
            :y="height - PAD.b - 8"
            class="fill-muted-foreground text-[10px]"
          >
            {{ limitLabel }}
          </text>
        </template>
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
    </div>
  </div>
</template>

<script setup lang="ts">
import { useResizeObserver } from "@vueuse/core";
import { computed, ref, useId } from "vue";

export interface GraphCurve {
  key: string;
  label: string;
  db: number[];
  /** the colour, as a stroke-… class */
  class: string;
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
    /** marks how far up the correction may go, with a text */
    limitAt?: number | null;
    limitLabel?: string;
    /** outside this range the measurement did not stand clear of the noise */
    trusted?: [number, number];
    /** the highest frequency drawn */
    top?: number;
  }>(),
  {
    height: 240,
    shadeBelow: null,
    limitAt: null,
    limitLabel: "",
    trusted: undefined,
    top: 20000,
  },
);

const F_LO = 20;
const GRID_F = [20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000];
const gridF = computed(() => GRID_F.filter((f) => f <= props.top));
const PAD = { l: 34, r: 10, t: 10, b: 20 };

const maskId = `eq-trusted-${useId()}`;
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
  (Math.log(f / F_LO) / Math.log(props.top / F_LO)) *
    (width.value - PAD.l - PAD.r);
const yOf = (db: number) => {
  const r = range.value;
  const v = Math.max(-r, Math.min(r, db));
  return PAD.t + ((r - v) / (2 * r)) * (props.height - PAD.t - PAD.b);
};
const pathOf = (db: number[]) =>
  db
    .filter((_, i) => props.freqs[i] <= props.top)
    .map(
      (v, i) =>
        `${i ? "L" : "M"}${xOf(props.freqs[i]).toFixed(1)},${yOf(v).toFixed(1)}`,
    )
    .join("");
</script>
