<template>
  <svg
    :width="width"
    :height="height"
    :viewBox="`${-pad} ${-pad} ${width} ${height}`"
    class="block select-none overflow-visible"
    aria-hidden="true"
  >
    <defs>
      <clipPath :id="`${uid}-room`">
        <rect :width="w" :height="h" />
      </clipPath>
      <radialGradient
        :id="`${uid}-sound`"
        gradientUnits="userSpaceOnUse"
        cx="0"
        cy="0"
        :r="reach"
      >
        <stop
          offset="0"
          class="[stop-color:var(--primary)]"
          stop-opacity="0.42"
        />
        <stop offset="1" class="[stop-color:var(--primary)]" stop-opacity="0" />
      </radialGradient>
    </defs>

    <rect :width="w" :height="h" class="fill-background" />
    <path :d="grid" class="stroke-border" stroke-width="1" opacity="0.6" />

    <g :opacity="quiet ? 0.55 : 1">
      <FurnitureShape
        v-for="f in furniture"
        :key="f.id"
        :f="f"
        :scale="scale"
        :selected="f.id === selectedId"
      />
    </g>

    <!-- where the sound goes -->
    <g v-if="sound" :clip-path="`url(#${uid}-room)`">
      <g
        v-for="s in plan.speakers"
        :key="s.id"
        :transform="`translate(${s.x * scale} ${s.y * scale}) rotate(${s.rotation})`"
        :fill="`url(#${uid}-sound)`"
      >
        <path :d="cone" />
        <path
          v-if="sound.backwards"
          :d="cone"
          transform="rotate(180)"
          opacity="0.6"
        />
      </g>
    </g>
    <g v-if="corners.length" class="fill-amber-500/25">
      <path v-for="(d, i) in corners" :key="i" :d="d" />
    </g>

    <!-- walls, with windows, doors and openings in them -->
    <rect
      :width="w"
      :height="h"
      fill="none"
      class="stroke-foreground/70"
      stroke-width="5"
      stroke-linejoin="round"
    />
    <g
      v-for="o in openings"
      :key="o.id"
      :transform="o.transform"
      :class="o.id === selectedId ? 'stroke-primary' : 'stroke-foreground/70'"
    >
      <line :x2="o.length" class="stroke-background" stroke-width="7" />
      <template v-if="o.kind === 'window'">
        <line :x2="o.length" y1="-2.5" y2="-2.5" stroke-width="1.2" />
        <line :x2="o.length" y1="2.5" y2="2.5" stroke-width="1.2" />
      </template>
      <template v-else-if="o.kind === 'door'">
        <path
          :d="`M0 0V${o.length}A${o.length} ${o.length} 0 0 0 ${o.length} 0`"
          fill="none"
          stroke-width="1"
          opacity="0.6"
        />
      </template>
      <line
        v-else
        :x2="o.length"
        stroke-width="1.5"
        stroke-dasharray="3 4"
        opacity="0.7"
      />
    </g>

    <!-- where each speaker points -->
    <g
      v-if="aim"
      class="stroke-primary"
      :stroke-width="focus === 'toe' ? 2.5 : 1.5"
    >
      <line
        v-for="s in plan.speakers"
        :key="s.id"
        :transform="`translate(${s.x * scale} ${s.y * scale}) rotate(${s.rotation})`"
        :y2="aimLength"
        stroke-dasharray="5 5"
        :clip-path="undefined"
      />
    </g>
    <g v-for="line in lines" :key="line.id" :class="STATUS_CLASS[line.status]">
      <line
        v-bind="line.ends"
        class="stroke-current"
        :stroke-width="line.strong ? 3 : 1.5"
        :opacity="line.faded ? 0.2 : 1"
      />
    </g>

    <!-- speakers -->
    <g
      v-for="s in plan.speakers"
      :key="s.id"
      :transform="`translate(${s.x * scale} ${s.y * scale}) rotate(${s.rotation})`"
    >
      <circle
        v-if="lit"
        :r="Math.max(sw, sd) / 2 + 12"
        class="fill-primary/15 stroke-primary"
      />
      <rect
        :x="-sw / 2"
        :y="-sd / 2"
        :width="sw"
        :height="sd"
        :rx="Math.min(sw, sd) * (round ? 0.5 : 0.12)"
        class="fill-foreground stroke-background"
        stroke-width="1.5"
      />
      <path
        v-if="!round"
        :d="front"
        fill="none"
        class="stroke-primary"
        stroke-width="3"
        stroke-linecap="round"
      />
    </g>

    <!-- where you sit -->
    <g
      v-if="seat"
      :transform="`translate(${seat.x * scale} ${seat.y * scale})`"
      :opacity="points ? 0.35 : 1"
    >
      <circle
        r="15"
        class="fill-primary stroke-background"
        stroke-width="2"
        :class="{ 'stroke-foreground!': focus === 'seat' }"
      />
      <circle cy="-3.5" r="4" class="fill-primary-foreground" />
      <path d="M-7.5 8.5a7.5 6.5 0 0 1 15 0z" class="fill-primary-foreground" />
    </g>

    <!-- where to hold the microphone -->
    <g
      v-for="(p, i) in points ?? []"
      :key="i"
      :transform="`translate(${p.x * scale} ${p.y * scale})`"
    >
      <circle
        v-if="i === current"
        r="18"
        class="fill-none stroke-primary motion-safe:animate-pulse"
        stroke-width="3"
      />
      <circle
        r="11"
        stroke-width="2"
        :class="
          done?.includes(i)
            ? 'fill-emerald-600 stroke-background'
            : i === current || current === undefined
              ? 'fill-primary stroke-background'
              : 'fill-card stroke-primary'
        "
      />
      <path
        v-if="done?.includes(i)"
        d="M-4.5 0.5L-1.5 4L5 -3.5"
        fill="none"
        class="stroke-white"
        stroke-width="2.2"
        stroke-linecap="round"
        stroke-linejoin="round"
      />
      <text
        v-else
        y="4"
        text-anchor="middle"
        class="text-[12px] font-bold"
        :class="
          i === current || current === undefined
            ? 'fill-primary-foreground'
            : 'fill-foreground'
        "
      >
        {{ i + 1 }}
      </text>
    </g>

    <!-- what the advice is about -->
    <g
      v-for="m in marks ?? []"
      :key="`mark-${m.n}`"
      :transform="`translate(${m.x * scale} ${m.y * scale})`"
    >
      <rect
        x="-9"
        y="-9"
        width="18"
        height="18"
        rx="5"
        class="fill-amber-400 stroke-background"
        stroke-width="1.5"
      />
      <text y="4" text-anchor="middle" class="fill-black text-[11px] font-bold">
        {{ m.n }}
      </text>
    </g>

    <DistanceChip
      v-for="c in chips"
      :key="c.id"
      :x="c.x"
      :y="c.y"
      :text="c.text"
      :status="c.status"
    />
  </svg>
</template>

<script setup lang="ts">
// The room from above. Only draws: what can be moved lies on top of it (RoomEditor.vue), and
// the measuring page shows it as it is (PlanView.vue). Claude AI, 2026-12-20.
import { computed, useId } from "vue";
import type { Opening, Point, RoomPlan } from "../roomplan/types";
import type { StepFocus } from "./catalogue";
import DistanceChip from "./DistanceChip.vue";
import FurnitureShape from "./FurnitureShape.vue";
import { wallLength } from "./furniture";
import type { Measure, MeasureKey } from "./layout";
import { STATUS_CLASS, valueText } from "./sentences";

const props = defineProps<{
  plan: RoomPlan;
  /** pixels per metre */
  scale: number;
  /** air around the room, pixels */
  pad: number;
  /** metres, seen from above */
  speakerSize: { width: number; depth: number };
  /** where the sound goes; left out: not shown */
  sound?: { spread: number; backwards: boolean } | null;
  /** lines that show where the speakers point */
  aim?: boolean;
  /** a panel: its front is curved */
  curved?: boolean;
  measures?: Measure[];
  focus?: StepFocus | null;
  hideSeat?: boolean;
  /** numbered points, with the one to go to and the ones done */
  points?: Point[];
  current?: number;
  done?: number[];
  selectedId?: string | null;
  /** where a piece of advice has its place, with its number in the list */
  marks?: (Point & { n: number })[];
}>();

const uid = useId();
const w = computed(() => props.plan.room.width * props.scale);
const h = computed(() => props.plan.room.depth * props.scale);
const width = computed(() => w.value + props.pad * 2);
const height = computed(() => h.value + props.pad * 2);
const quiet = computed(() => !!props.points || !!props.measures);

const LAYER = { rug: 0, curtains: 2 } as Record<string, number>;
const furniture = computed(() =>
  [...props.plan.furniture].sort(
    (a, b) => (LAYER[a.kind] ?? 1) - (LAYER[b.kind] ?? 1),
  ),
);
const grid = computed(() => {
  const lines: string[] = [];
  for (let x = 1; x < props.plan.room.width; x++)
    lines.push(`M${x * props.scale} 0V${h.value}`);
  for (let y = 1; y < props.plan.room.depth; y++)
    lines.push(`M0 ${y * props.scale}H${w.value}`);
  return lines.join("");
});

/** Along its wall, with the room on the side a door opens to. */
function openingTransform(o: Opening): string {
  const from = o.offset * props.scale;
  const to = (o.offset + o.width) * props.scale;
  if (o.wall === "top") return `translate(${from} 0)`;
  if (o.wall === "right") return `translate(${w.value} ${from}) rotate(90)`;
  if (o.wall === "bottom") return `translate(${to} ${h.value}) rotate(180)`;
  return `translate(0 ${to}) rotate(-90)`;
}
const openings = computed(() =>
  props.plan.room.openings
    .filter((o) => wallLength(o.wall, props.plan.room) > 0)
    .map((o) => ({
      id: o.id,
      kind: o.kind,
      length: o.width * props.scale,
      transform: openingTransform(o),
    })),
);

// ---------- speakers ----------
/** a small speaker is still to be seen */
const SMALLEST = 26;
const sw = computed(() =>
  Math.max(props.speakerSize.width * props.scale, SMALLEST),
);
const sd = computed(() =>
  Math.max(props.speakerSize.depth * props.scale, SMALLEST * 0.7),
);
const round = computed(
  () => props.speakerSize.width < 0.16 && sw.value / sd.value < 1.5,
);
const front = computed(() => {
  const [x, y] = [sw.value / 2 - 1, sd.value / 2];
  return props.curved
    ? `M${-x} ${y - 1}Q0 ${y + 7} ${x} ${y - 1}`
    : `M${-x} ${y}H${x}`;
});
const REACH_M = 3.4;
const reach = computed(() => REACH_M * props.scale);
const cone = computed(() => {
  const r = reach.value;
  const spread = props.sound?.spread ?? 0;
  if (spread >= 360)
    return `M${-r} 0A${r} ${r} 0 1 1 ${r} 0A${r} ${r} 0 1 1 ${-r} 0`;
  const a = (spread / 2) * (Math.PI / 180);
  const [x, y] = [Math.sin(a) * r, Math.cos(a) * r];
  return `M0 0L${x} ${y}A${r} ${r} 0 ${spread > 180 ? 1 : 0} 1 ${-x} ${y}Z`;
});
const seat = computed(() =>
  props.hideSeat ? undefined : props.plan.seats.find((s) => s.priority === 1),
);
const aimLength = computed(() => {
  const s = props.plan.speakers[0];
  const to = props.plan.seats[0];
  return s && to
    ? Math.max(Math.hypot(to.x - s.x, to.y - s.y), 1) * props.scale
    : 0;
});

// ---------- what a step is about ----------
const FOCUS_LINES: Partial<Record<StepFocus, MeasureKey[]>> = {
  walls: ["rear", "side"],
  rear: ["rear"],
  side: ["side"],
  around: ["rear", "side"],
  corner: ["rear", "side"],
  between: ["between"],
  seat: ["seat", "balance", "between"],
  level: ["rear"],
  toe: [],
};
const wanted = computed(() =>
  props.focus ? FOCUS_LINES[props.focus] : undefined,
);
const lit = computed(
  () => !!props.focus && (!wanted.value || props.focus === "level"),
);
const CORNER_M = 0.8;
const corners = computed(() => {
  if (props.focus !== "corner") return [];
  const r = CORNER_M * props.scale;
  return [
    `M0 0H${r}A${r} ${r} 0 0 1 0 ${r}Z`,
    `M${w.value} 0H${w.value - r}A${r} ${r} 0 0 0 ${w.value} ${r}Z`,
  ];
});

const lines = computed(() =>
  (props.measures ?? []).flatMap((m) => {
    if (!m.line) return [];
    const [a, b] = m.line.map((p) => ({
      x: (p.x / 100) * props.scale,
      y: (p.y / 100) * props.scale,
    }));
    const strong = !!wanted.value?.includes(m.key);
    return [
      {
        id: `${m.key}-${m.side}`,
        measure: m,
        status: m.status,
        a,
        b,
        ends: { x1: a.x, y1: a.y, x2: b.x, y2: b.y },
        strong,
        faded: !!props.focus && !strong,
      },
    ];
  }),
);
const BESIDE = 38;
const EDGE = { x: 34, y: 12 };
const BELOW_REAR = 36;
const BEHIND_SEAT = 32;
/** The numbers: one of a pair that measures the same, and only what the step is about. */
const chips = computed(() => {
  const shown = lines.value.filter(
    (l) =>
      l.measure.key !== "balance" &&
      !l.faded &&
      !lines.value.some(
        (o) =>
          o.measure.key === l.measure.key &&
          o.measure.value === l.measure.value &&
          o.measure.side !== l.measure.side &&
          // the left one tells about the wall behind, the right one about the side
          l.measure.side === (l.measure.key === "rear" ? "right" : "left"),
      ),
  );
  return shown.map((l) => {
    let x = (l.a.x + l.b.x) / 2;
    let y = (l.a.y + l.b.y) / 2;
    if (l.measure.key === "seat") {
      // just behind the seat, clear of the handles that turn the speakers
      const two = shown.filter((o) => o.measure.key === "seat").length > 1;
      x = l.b.x + (two ? (l.measure.side === "right" ? BESIDE : -BESIDE) : 0);
      y =
        l.b.y + (l.b.y + BEHIND_SEAT + EDGE.y > h.value ? -1 : 1) * BEHIND_SEAT;
    }
    if (l.measure.key === "rear") {
      // on the outside of the speaker, where there is space for it
      const out = l.measure.side === "right" ? 1 : -1;
      const space = out > 0 ? w.value - x : x;
      x += space > BESIDE + EDGE.x ? out * BESIDE : -out * BESIDE;
    }
    // below the speaker, and below the number to the wall behind
    if (l.measure.key === "side")
      y = Math.max(y + sd.value / 2 + 12, BELOW_REAR);
    return {
      id: l.id,
      x: Math.min(Math.max(x, EDGE.x), Math.max(w.value - EDGE.x, EDGE.x)),
      y: Math.min(Math.max(y, EDGE.y), h.value - EDGE.y),
      text: valueText(l.measure),
      status: l.status,
    };
  });
});
</script>
