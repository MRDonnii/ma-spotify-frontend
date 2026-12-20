<template>
  <g
    :transform="`translate(${f.x * scale} ${f.y * scale}) rotate(${f.rotation})`"
    class="stroke-muted-foreground/60"
    :class="{ 'stroke-primary!': selected }"
    :stroke-width="selected ? 2 : 1"
    stroke-linejoin="round"
  >
    <template v-if="f.kind === 'rug'">
      <rect v-bind="box" rx="3" class="fill-primary/10" />
      <rect
        v-bind="inset(4)"
        rx="2"
        fill="none"
        stroke-dasharray="2 3"
        opacity="0.7"
      />
    </template>
    <path
      v-else-if="f.kind === 'curtains'"
      :d="wave"
      fill="none"
      stroke-width="2.5"
      stroke-linecap="round"
    />
    <template v-else-if="f.kind === 'sofa' || f.kind === 'armchair'">
      <rect v-bind="box" rx="6" class="fill-muted" />
      <rect
        v-for="(x, i) in cushions"
        :key="i"
        :x="x"
        :y="-d / 2 + back"
        :width="cushion"
        :height="d - back - 2"
        rx="4"
        class="fill-card"
      />
    </template>
    <template v-else-if="f.kind === 'cornerSofa'">
      <path :d="corner" class="fill-muted" />
      <path :d="cornerSeat" class="fill-card" />
    </template>
    <template v-else-if="f.kind === 'bed'">
      <rect v-bind="box" rx="4" class="fill-muted" />
      <rect
        :x="-w / 2 + 2"
        :y="-d / 2 + d * 0.3"
        :width="w - 4"
        :height="d * 0.7 - 2"
        rx="3"
        class="fill-card"
      />
      <rect
        v-for="(x, i) in pillows"
        :key="i"
        :x="x - pillow / 2"
        :y="-d / 2 + 4"
        :width="pillow"
        :height="d * 0.2"
        rx="3"
        class="fill-card"
      />
    </template>
    <template v-else-if="f.kind === 'diningTable'">
      <rect
        v-for="(c, i) in chairs"
        :key="i"
        :x="c.x - chair / 2"
        :y="c.y - chair / 2"
        :width="chair"
        :height="chair"
        rx="3"
        class="fill-card"
      />
      <rect
        :x="-w / 2"
        :y="-table / 2"
        :width="w"
        :height="table"
        rx="4"
        class="fill-muted"
      />
    </template>
    <template v-else>
      <rect
        v-bind="box"
        :rx="f.kind === 'lowTable' ? 5 : 1"
        class="fill-muted"
      />
      <path v-if="detail" :d="detail" fill="none" opacity="0.8" />
    </template>
  </g>
</template>

<script setup lang="ts">
// One piece of furniture seen from above, drawn around its own middle: its back is up and it
// is turned as a whole. Claude AI, 2026-12-20.
import { computed } from "vue";
import { CORNER_SOFA_SEAT, type Furniture } from "../roomplan/types";
import { placesIn } from "./furniture";

const props = defineProps<{
  f: Furniture;
  /** pixels per metre */
  scale: number;
  selected?: boolean;
}>();
const w = computed(() => props.f.width * props.scale);
const d = computed(() => props.f.depth * props.scale);
const inset = (by: number) => ({
  x: -w.value / 2 + by,
  y: -d.value / 2 + by,
  width: Math.max(w.value - by * 2, 1),
  height: Math.max(d.value - by * 2, 1),
});
const box = computed(() => inset(0));

// sofas: a back, two arms and a cushion for each place
const back = computed(() => d.value * 0.24);
const places = computed(() => placesIn(props.f).length);
const ARM = 0.13;
const cushion = computed(
  () => (w.value - 2 * ARM * props.scale) / Math.max(places.value, 1),
);
const cushions = computed(() =>
  Array.from(
    { length: places.value },
    (_, i) => -w.value / 2 + ARM * props.scale + i * cushion.value,
  ),
);
const cornerPath = (by: number) => {
  const seat = CORNER_SOFA_SEAT * props.scale;
  const [x, y] = [w.value / 2 - by, d.value / 2 - by];
  const s = props.f.side === "right" ? -1 : 1;
  const inner = Math.min(seat - by, 2 * y);
  const along = -x + Math.min(seat - by * 2, 2 * x);
  return [
    `M${-x * s} ${-y}`,
    `L${x * s} ${-y}`,
    `L${x * s} ${-y + inner}`,
    `L${along * s} ${-y + inner}`,
    `L${along * s} ${y}`,
    `L${-x * s} ${y}Z`,
  ].join("");
};
const corner = computed(() => cornerPath(0));
const cornerSeat = computed(() => cornerPath(0.14 * props.scale));

const pillows = computed(() =>
  places.value > 1 ? [-w.value / 4, w.value / 4] : [0],
);
const pillow = computed(() => (w.value / pillows.value.length) * 0.8);

const CHAIR = 0.42;
const chair = computed(() => CHAIR * props.scale);
const table = computed(() =>
  Math.max(d.value - 1.6 * chair.value, d.value * 0.3),
);
const chairs = computed(() =>
  placesIn({ ...props.f, x: 0, y: 0, rotation: 0 }).map((p) => ({
    x: p.x * props.scale,
    y: p.y * props.scale,
  })),
);

const detail = computed(() => {
  const [x, y] = [w.value / 2, d.value / 2];
  if (props.f.kind === "tvUnit") return `M${-x * 0.75} ${-y * 0.2}H${x * 0.75}`;
  if (props.f.kind !== "bookcase") return "";
  const shelves = Math.max(2, Math.round(props.f.width / 0.25));
  return Array.from(
    { length: shelves - 1 },
    (_, i) => `M${-x + ((i + 1) * 2 * x) / shelves} ${-y}V${y}`,
  ).join("");
});
const WAVE_PX = 8;
const wave = computed(() => {
  const waves = Math.max(2, Math.round(w.value / WAVE_PX));
  const step = w.value / waves;
  return `M${-w.value / 2} 0${Array.from(
    { length: waves },
    (_, i) => `q${step / 2} ${i % 2 ? 6 : -6} ${step} 0`,
  ).join("")}`;
});
</script>
