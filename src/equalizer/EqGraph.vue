<template>
  <div
    ref="wrap"
    class="relative w-full select-none"
    :style="{ height: `${height}px` }"
  >
    <svg
      class="absolute inset-0 size-full touch-pan-y"
      :viewBox="`0 0 ${width} ${height}`"
      role="img"
      :aria-label="$t('equalizer.graph_label')"
      @touchstart="onTouch"
      @pointerdown="onDown"
      @pointermove="onMove"
      @pointerup="onUp"
      @pointercancel="onUp"
      @wheel="onWheel"
      @dblclick="onDbl"
    >
      <!-- grid -->
      <g class="text-[10px]" fill="currentColor">
        <line
          v-for="f in GRID_F"
          :key="`f${f}`"
          :x1="xOf(f)"
          :x2="xOf(f)"
          :y1="PAD.t"
          :y2="height - PAD.b"
          class="stroke-foreground/10"
        />
        <text
          v-for="f in GRID_F"
          :key="`ft${f}`"
          :x="xOf(f)"
          :y="height - 6"
          text-anchor="middle"
          class="fill-muted-foreground"
        >
          {{ f >= 1000 ? `${f / 1000}k` : f }}
        </text>
        <template v-for="db in dbLines" :key="`d${db}`">
          <line
            :x1="PAD.l"
            :x2="width - PAD.r"
            :y1="yOf(db)"
            :y2="yOf(db)"
            :class="db === 0 ? 'stroke-foreground/30' : 'stroke-foreground/10'"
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
      <!-- the selected band on its own -->
      <path
        v-if="selectedPath"
        :d="selectedPath"
        class="fill-none stroke-foreground/40"
        stroke-width="1.5"
        stroke-dasharray="4 3"
      />
      <!-- the curve per ear -->
      <path
        v-if="ears"
        :d="curvePath('R')"
        class="fill-none stroke-sky-400"
        stroke-width="2"
      />
      <path :d="areaPath" class="fill-primary/12 stroke-none" />
      <path
        :d="curvePath('L')"
        class="fill-none"
        :class="ears ? 'stroke-amber-500' : 'stroke-primary'"
        stroke-width="2.5"
      />
      <!-- the band handles -->
      <g v-for="(pt, i) in points" :key="pt.id">
        <circle
          :cx="xOf(pt.freq)"
          :cy="yOf(pt.dot)"
          :r="(pt.id === selectedId ? 9 : 7) + (coarse ? 4 : 0)"
          :class="[
            pt.enabled ? 'fill-primary' : 'fill-muted-foreground/60',
            pt.id === selectedId ? 'stroke-foreground' : 'stroke-background/70',
          ]"
          stroke-width="2"
          class="cursor-grab"
        />
        <text
          :x="xOf(pt.freq)"
          :y="yOf(pt.dot) + 3.5"
          text-anchor="middle"
          class="pointer-events-none fill-primary-foreground text-[9px] font-bold"
        >
          {{ i + 1 }}
        </text>
      </g>
    </svg>
    <div
      v-if="ears"
      class="pointer-events-none absolute right-3 top-2 flex gap-3 text-xs"
    >
      <span class="text-amber-600 dark:text-amber-400">{{
        $t("equalizer.ear.L")
      }}</span>
      <span class="text-sky-400">{{ $t("equalizer.ear.R") }}</span>
    </div>
  </div>
</template>

<script setup lang="ts">
import {
  useEventListener,
  useMediaQuery,
  useResizeObserver,
} from "@vueuse/core";
import { computed, ref } from "vue";
import { bandResponse, logFreqs, totalResponse } from "./biquad";
import { engineModel } from "./chain";
import {
  typeHasGain,
  usesEars,
  type EqBand,
  type EqEar,
  type EqModel,
} from "./model";

const props = withDefaults(
  defineProps<{
    model: EqModel;
    selectedId?: string | null;
    height?: number;
    range?: number;
  }>(),
  { selectedId: null, height: 260, range: 15 },
);
const emit = defineEmits<{
  select: [id: string];
  drag: [id: string, value: { freq: number; gain: number }];
  dragStart: [id: string];
  q: [id: string, q: number];
  add: [freq: number, gain: number];
}>();

const F_LO = 20;
const F_HI = 20000;
const GRID_F = [20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000];
const PAD = { l: 34, r: 10, t: 10, b: 20 };
const FREQS = logFreqs(220);
const HIT_RADIUS = 16;
const TOUCH_RADIUS = 26;
const coarse = useMediaQuery("(pointer: coarse)");
const Q_STEP = 1.1;

const wrap = ref<HTMLElement>();
const width = ref(600);
useResizeObserver(wrap, (entries) => {
  width.value = Math.max(240, entries[0].contentRect.width);
});

const xOf = (f: number) =>
  PAD.l +
  (Math.log(f / F_LO) / Math.log(F_HI / F_LO)) * (width.value - PAD.l - PAD.r);
const fOf = (x: number) => {
  const t = Math.min(
    Math.max((x - PAD.l) / (width.value - PAD.l - PAD.r), 0),
    1,
  );
  return F_LO * Math.pow(F_HI / F_LO, t);
};
const yOf = (db: number) => {
  const clamped = Math.max(-props.range, Math.min(props.range, db));
  return (
    PAD.t +
    ((props.range - clamped) / (2 * props.range)) *
      (props.height - PAD.t - PAD.b)
  );
};
const dbOf = (y: number) =>
  props.range -
  ((y - PAD.t) / (props.height - PAD.t - PAD.b)) * 2 * props.range;

const dbLines = computed(() => {
  const step = props.range > 12 ? 6 : 3;
  const out: number[] = [];
  for (
    let db = -Math.floor(props.range / step) * step;
    db <= props.range;
    db += step
  )
    out.push(db);
  return out;
});

const ears = computed(() => usesEars(props.model));
const played = computed(() => engineModel(props.model));

const responses = computed<Record<EqEar, number[]>>(() => ({
  L: props.model.enabled
    ? totalResponse(played.value, FREQS, "L")
    : FREQS.map(() => 0),
  R: props.model.enabled
    ? totalResponse(played.value, FREQS, "R")
    : FREQS.map(() => 0),
}));

const curvePath = (ear: EqEar) =>
  responses.value[ear]
    .map(
      (db, i) =>
        `${i ? "L" : "M"}${xOf(FREQS[i]).toFixed(1)},${yOf(db).toFixed(1)}`,
    )
    .join("");
const areaPath = computed(
  () =>
    `${curvePath("L")}L${xOf(F_HI).toFixed(1)},${yOf(0).toFixed(1)}L${xOf(F_LO).toFixed(1)},${yOf(0).toFixed(1)}Z`,
);

const selectedPath = computed(() => {
  const band = props.model.bands.find((b) => b.id === props.selectedId);
  if (!band) return "";
  return bandResponse({ ...band, enabled: true }, FREQS)
    .map(
      (db, i) =>
        `${i ? "L" : "M"}${xOf(FREQS[i]).toFixed(1)},${yOf(db).toFixed(1)}`,
    )
    .join("");
});

interface Point {
  id: string;
  freq: number;
  dot: number;
  enabled: boolean;
  band: EqBand;
}
// a handle sits on its gain; bands without one sit on the curve of their own response
const points = computed<Point[]>(() =>
  props.model.bands.map((band) => ({
    id: band.id,
    freq: band.freq,
    dot: typeHasGain(band.type)
      ? band.gain
      : bandResponse({ ...band, enabled: true }, [band.freq])[0],
    enabled: band.enabled,
    band,
  })),
);

const local = (
  e: Pick<MouseEvent, "clientX" | "clientY">,
  svg: EventTarget | null,
) => {
  const r = (svg as Element).getBoundingClientRect();
  return {
    x: ((e.clientX - r.left) / r.width) * width.value,
    y: ((e.clientY - r.top) / r.height) * props.height,
  };
};
const hit = (x: number, y: number, radius = HIT_RADIUS) => {
  let best: Point | null = null;
  let bestD = radius;
  for (const pt of points.value) {
    const d = Math.hypot(xOf(pt.freq) - x, yOf(pt.dot) - y);
    if (d < bestD) {
      best = pt;
      bestD = d;
    }
  }
  return best;
};

/** The point a finger may move: the one it tapped, until the page is scrolled. A finger on its way
 *  down the page would otherwise take along any point it happens to land on. */
const picked = ref<string | null>(null);
let tap: { id: string; pointer: number; x: number; y: number } | null = null;
const TAP_PX = 10;
useEventListener(document, "scroll", () => (picked.value = null), {
  capture: true,
  passive: true,
});

let drag: { id: string; pointer: number; fixedGain: boolean } | null = null;

// a finger on the picked point moves it, anywhere else it scrolls the page: browsers take touch-action
// from the svg only, not from the shapes in it
function onTouch(e: TouchEvent) {
  const { x, y } = local(e.touches[0], e.currentTarget);
  const pt = hit(x, y, TOUCH_RADIUS);
  if (pt && pt.id === picked.value) e.preventDefault();
}
function onDown(e: PointerEvent) {
  const { x, y } = local(e, e.currentTarget);
  const pt = hit(x, y, e.pointerType === "touch" ? TOUCH_RADIUS : HIT_RADIUS);
  if (!pt) return;
  if (e.pointerType === "touch" && pt.id !== picked.value) {
    tap = { id: pt.id, pointer: e.pointerId, x: e.clientX, y: e.clientY };
    return;
  }
  (e.currentTarget as Element).setPointerCapture(e.pointerId);
  drag = {
    id: pt.id,
    pointer: e.pointerId,
    fixedGain: !typeHasGain(pt.band.type),
  };
  emit("select", pt.id);
  emit("dragStart", pt.id);
}
function onMove(e: PointerEvent) {
  if (!drag || drag.pointer !== e.pointerId) return;
  const { x, y } = local(e, e.currentTarget);
  const band = props.model.bands.find((b) => b.id === drag!.id);
  if (!band) return;
  const freq = Math.round(fOf(x) * 10) / 10;
  const gain = drag.fixedGain
    ? band.gain
    : Math.round(Math.max(-props.range, Math.min(props.range, dbOf(y))) * 10) /
      10;
  emit("drag", drag.id, { freq, gain });
}
function onUp(e: PointerEvent) {
  if (drag && drag.pointer === e.pointerId) drag = null;
  if (tap?.pointer !== e.pointerId) return;
  const { id, x, y } = tap;
  tap = null;
  if (
    e.type !== "pointerup" ||
    Math.hypot(e.clientX - x, e.clientY - y) > TAP_PX
  )
    return;
  picked.value = id;
  emit("select", id);
}
// the wheel scrolls the page; only with Shift held does it set the width of a band
function onWheel(e: WheelEvent) {
  if (!e.shiftKey) return;
  const { x, y } = local(e, e.currentTarget);
  const pt = hit(x, y) ?? points.value.find((p) => p.id === props.selectedId);
  if (!pt) return;
  e.preventDefault();
  const q = Math.min(
    Math.max(
      pt.band.q * Math.pow(Q_STEP, (e.deltaY || e.deltaX) < 0 ? 1 : -1),
      0.1,
    ),
    20,
  );
  emit("q", pt.id, Math.round(q * 1000) / 1000);
}
function onDbl(e: MouseEvent) {
  const { x, y } = local(e, e.currentTarget);
  if (hit(x, y)) return;
  emit("add", Math.round(fOf(x)), Math.round(dbOf(y) * 10) / 10);
}
</script>
