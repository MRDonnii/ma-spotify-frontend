<template>
  <div
    ref="box"
    class="flex w-full justify-center"
    @pointerdown.self="pick(null)"
  >
    <div
      v-if="scale > 0 && plan && speaker"
      class="relative"
      role="group"
      :aria-label="pt(`draw.${page.mode.value}`)"
    >
      <RoomDrawing
        :plan="plan"
        :scale="scale"
        :pad="PAD"
        :speaker-size="{
          width: speaker.width / 100,
          depth: speaker.depth / 100,
        }"
        :sound="mode === 'speakers' ? speaker : null"
        :aim="mode === 'speakers' && speaker.turns && speaker.pair"
        :curved="speaker.type === 'dipole'"
        :measures="mode === 'speakers' ? page.measures.value : undefined"
        :focus="mode === 'speakers' ? page.focus.value : null"
        :points="mode === 'mics' ? points : undefined"
        :marks="mode === 'room' ? marks : undefined"
        :selected-id="mode === 'room' ? selected : null"
      />
      <button
        v-for="h in handles"
        :key="h.id"
        type="button"
        class="absolute left-0 top-0 flex cursor-grab touch-none items-center justify-center rounded-lg border-0 bg-transparent p-0 outline-none transition-shadow hover:ring-2 hover:ring-primary/30 focus-visible:ring-3 focus-visible:ring-primary active:cursor-grabbing"
        :class="{
          'rounded-full': h.width === 0,
          'ring-2 ring-primary/50': dragging === h.id,
        }"
        :style="styleOf(h)"
        :aria-label="labelOf(h)"
        :aria-describedby="`${uid}-keys`"
        :aria-pressed="h.kind === 'furniture' ? selected === h.id : undefined"
        @pointerdown="start($event, h)"
        @pointermove="move($event, h)"
        @pointerup="stop"
        @pointercancel="stop"
        @lostpointercapture="stop"
        @touchmove.prevent
        @contextmenu.prevent
        @focus="pick(h)"
        @keydown="key($event, h)"
      >
        <span
          v-if="h.kind === 'turn'"
          class="flex size-7 items-center justify-center rounded-full border-2 border-primary bg-card text-primary shadow-sm"
        >
          <RotateCw class="size-3.5" />
        </span>
      </button>
      <span :id="`${uid}-keys`" class="sr-only">{{ pt("draw.keys") }}</span>
      <span class="sr-only" aria-live="polite">{{ said }}</span>
    </div>
  </div>
</template>

<script setup lang="ts">
// The drawing with handles on it. They are real buttons, so they can be reached and moved with
// the keyboard, and each is at least as large as a thumb. Claude AI, 2026-12-20.
import { RotateCw } from "@lucide/vue";
import { useElementSize, useWindowSize } from "@vueuse/core";
import { computed, ref, useId } from "vue";
import type { Point } from "../roomplan/types";
import {
  micHandles,
  moveHandle,
  nudgeHandle,
  seatHandle,
  speakerHandles,
  thingHandles,
  type Handle,
} from "./handles";
import RoomDrawing from "./RoomDrawing.vue";
import { adviceText, titleText, valueText } from "./sentences";
import { pt } from "./text";
import type { PlacementPage } from "./usePlacementPage";

const props = defineProps<{
  page: PlacementPage;
  points: Point[];
  marks: (Point & { n: number })[];
}>();
const emit = defineEmits<{
  /** turn or remove the thing in hand */
  turn: [id: string];
  remove: [id: string];
}>();
/** the furniture, window or door in hand */
const selected = defineModel<string | null>("selected", { required: true });

const uid = useId();
const PAD = 14;
const THUMB = 44;
const TURN_AT = 62;
const mode = computed(() => props.page.mode.value);
const plan = computed(() => props.page.plan.value);
const speaker = computed(() => props.page.speaker.value);

// ---------- how large it is drawn ----------
const box = ref<HTMLElement>();
const { width } = useElementSize(box);
const { width: across, height: screen } = useWindowSize();
/** a phone: the steps under the drawing are to be in view as well */
const PHONE = 600;
const maxHeight = computed(() =>
  across.value < PHONE
    ? Math.max(260, Math.min(440, screen.value * 0.42))
    : Math.max(360, Math.min(680, screen.value * 0.66)),
);
const scale = computed(() => {
  const room = plan.value?.room;
  if (!room || width.value < PAD * 4) return 0;
  return Math.min(
    (width.value - PAD * 2) / room.width,
    (maxHeight.value - PAD * 2) / room.depth,
  );
});

// ---------- the handles ----------
const handles = computed<Handle[]>(() => {
  const p = props.page.data.value;
  if (!p || !speaker.value) return [];
  if (mode.value === "mics") return micHandles(props.points);
  // a seat in a sofa goes where the sofa goes
  if (mode.value === "room")
    return p.mainPlace ? thingHandles(p) : [...thingHandles(p), seatHandle(p)];
  return [
    seatHandle(p),
    ...speakerHandles(p, speaker.value, TURN_AT / scale.value),
  ];
});
function styleOf(h: Handle) {
  const w = Math.max(h.width * scale.value, THUMB);
  const d = Math.max(h.depth * scale.value, THUMB);
  const x = h.x * scale.value + PAD - w / 2;
  const y = h.y * scale.value + PAD - d / 2;
  return {
    width: `${w}px`,
    height: `${d}px`,
    transform: `translate(${x}px, ${y}px) rotate(${h.rotation}deg)`,
  };
}
function labelOf(h: Handle): string {
  const at = [
    pt("draw.at", [Math.round(h.x * 100), Math.round(h.y * 100)]),
  ].join("");
  if (h.kind === "mic") return `${pt("draw.mic", [h.index + 1])}. ${at}`;
  if (h.kind === "furniture") return `${pt(`thing.${h.thing!.kind}`)}. ${at}`;
  if (h.kind === "opening") {
    const o = props.page.data.value?.openings.find((x) => x.id === h.id);
    return `${pt(`thing.${o?.kind ?? "window"}`)}. ${at}`;
  }
  const side =
    speaker.value?.pair === false ? null : h.index === 0 ? "left" : "right";
  const name =
    h.kind === "seat" ? "seat" : `${h.kind}${side ? `_${side}` : ""}`;
  const about = props.page.measures.value.filter((m) =>
    h.kind === "seat"
      ? m.key === "seat" || m.key === "balance"
      : h.kind === "turn"
        ? m.key === "toe" && m.side === side
        : (m.key === "rear" && m.side === side) ||
          (m.key === "side" && (m.side === side || !side)),
  );
  return [
    `${pt(`draw.${name}`)}.`,
    ...about.map((m) => `${titleText(m)}: ${valueText(m)}. ${adviceText(m)}`),
  ].join(" ");
}

// ---------- moving them ----------
const dragging = ref<string | null>(null);
let grip: Point = { x: 0, y: 0 };
let moved = false;
const said = ref("");

function pick(h: Handle | null) {
  if (mode.value !== "room") return;
  if (!h || h.kind === "furniture" || h.kind === "opening")
    selected.value = h?.id ?? null;
}
function pointIn(e: PointerEvent): Point {
  const frame = (e.currentTarget as HTMLElement).offsetParent as HTMLElement;
  const r = frame.getBoundingClientRect();
  return {
    x: (e.clientX - r.left - PAD) / scale.value,
    y: (e.clientY - r.top - PAD) / scale.value,
  };
}
function start(e: PointerEvent, h: Handle) {
  if (e.button !== 0) return;
  const el = e.currentTarget as HTMLElement;
  el.setPointerCapture(e.pointerId);
  const at = pointIn(e);
  grip = { x: h.x - at.x, y: h.y - at.y };
  moved = false;
  dragging.value = h.id;
  pick(h);
}
/** a thumb that only taps does not move anything */
const TAP_PX = 4;
function move(e: PointerEvent, h: Handle) {
  if (dragging.value !== h.id) return;
  const at = pointIn(e);
  const to = { x: at.x + grip.x, y: at.y + grip.y };
  if (!moved) {
    if (Math.hypot(to.x - h.x, to.y - h.y) * scale.value < TAP_PX) return;
    moved = true;
    props.page.remember();
  }
  props.page.edit((p) => moveHandle(p, h, to, true));
}
function stop() {
  dragging.value = null;
}

const ARROWS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};
const STEP_CM = 5;
function key(e: KeyboardEvent, h: Handle) {
  const arrow = ARROWS[e.key];
  const thing = h.kind === "furniture" || h.kind === "opening";
  if (arrow) {
    e.preventDefault();
    const by = e.shiftKey ? 1 : STEP_CM;
    if (!e.repeat) props.page.remember();
    props.page.edit((p) => nudgeHandle(p, h, arrow[0] * by, arrow[1] * by));
    const now = handles.value.find((x) => x.id === h.id);
    said.value = now ? labelOf(now) : "";
  } else if (thing && (e.key === "Delete" || e.key === "Backspace")) {
    e.preventDefault();
    emit("remove", h.id);
  } else if (h.kind === "furniture" && e.key.toLowerCase() === "r") {
    e.preventDefault();
    emit("turn", h.id);
  }
}
</script>
