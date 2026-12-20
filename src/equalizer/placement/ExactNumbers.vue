<template>
  <Collapsible v-model:open="open" class="rounded-lg border bg-card">
    <CollapsibleTrigger
      class="flex min-h-12 w-full items-center gap-2 px-4 py-2 text-left font-semibold"
    >
      <Ruler class="size-4 shrink-0 text-muted-foreground" />
      <span class="flex-1">{{ pt("exact.title") }}</span>
      <ChevronDown
        class="size-4 shrink-0 transition-transform"
        :class="{ 'rotate-180': open }"
      />
    </CollapsibleTrigger>
    <CollapsibleContent>
      <div class="flex flex-col gap-4 px-4 pb-4">
        <label v-if="speaker.pair" class="flex items-center gap-3 text-sm">
          <Switch
            :model-value="data.mirrored"
            @update:model-value="setMirrored"
          />
          {{ pt("exact.mirrored") }}
        </label>
        <div v-for="i in shown" :key="i" class="flex flex-col gap-2">
          <h3 v-if="shown.length > 1" class="m-0 text-sm font-semibold">
            {{ pt(i === 0 ? "draw.speaker_left" : "draw.speaker_right") }}
          </h3>
          <NumberStepper
            :label="pt('exact.rear')"
            :model-value="rearGap(data.layout.speakers[i], speaker)"
            :min="0"
            :max="limit.rear"
            @change="$event !== undefined && setRear(i, $event)"
          />
          <NumberStepper
            :label="pt(sideLabel(i))"
            :model-value="sideGap(data.layout, i, speaker).gap"
            :min="0"
            :max="limit.side"
            @change="$event !== undefined && setSide(i, $event)"
          />
          <NumberStepper
            v-if="speaker.turns && speaker.pair"
            :label="pt('exact.toe')"
            :model-value="data.layout.speakers[i].toe"
            :min="TOE_LIMITS.min"
            :max="TOE_LIMITS.max"
            :step="1"
            unit="°"
            @change="$event !== undefined && setSpot(i, { toe: $event })"
          />
        </div>
        <NumberStepper
          v-if="!speaker.pair"
          :label="pt('exact.height')"
          :model-value="data.layout.height"
          :min="HEIGHT_LIMITS.min"
          :max="HEIGHT_LIMITS.max"
          @change="setHeight"
        />
        <div class="flex flex-col gap-2">
          <h3 class="m-0 text-sm font-semibold">{{ pt("draw.seat") }}</h3>
          <NumberStepper
            :label="pt('exact.seat_behind')"
            :model-value="
              Math.round(data.layout.room.length - data.layout.seat.y)
            "
            :min="SEAT_MARGIN"
            :max="data.layout.room.length - SEAT_MARGIN"
            @change="
              $event !== undefined &&
              setSeat({ y: data.layout.room.length - $event })
            "
          />
          <NumberStepper
            :label="pt('exact.seat_left')"
            :model-value="Math.round(data.layout.seat.x)"
            :min="SEAT_MARGIN"
            :max="data.layout.room.width - SEAT_MARGIN"
            @change="$event !== undefined && setSeat({ x: $event })"
          />
        </div>
      </div>
    </CollapsibleContent>
  </Collapsible>
</template>

<script setup lang="ts">
// The same as dragging, for who has a tape measure in the hand. Claude AI, 2026-12-20.
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Switch } from "@/components/ui/switch";
import { ChevronDown, Ruler } from "@lucide/vue";
import { computed, ref } from "vue";
import { moveSpeaker } from "./handles";
import {
  HEIGHT_LIMITS,
  mirrored,
  rearGap,
  SEAT_MARGIN,
  sideGap,
  TOE_LIMITS,
  type Spot,
} from "./layout";
import NumberStepper from "./NumberStepper.vue";
import type { Placement } from "./placementData";
import type { Speaker } from "./resolve";
import { pt } from "./text";

const props = defineProps<{ data: Placement; speaker: Speaker }>();
const emit = defineEmits<{ change: [how: (p: Placement) => Placement] }>();
const open = ref(false);

const shown = computed(() =>
  props.speaker.pair && !props.data.mirrored ? [0, 1] : [0],
);
const limit = computed(() => ({
  rear: Math.floor(props.data.layout.room.length - props.speaker.depth),
  side: Math.floor(
    (props.data.layout.room.width - props.speaker.width) /
      (props.speaker.pair && props.data.mirrored ? 2 : 1),
  ),
}));
const sideLabel = (i: number) =>
  props.speaker.pair
    ? "exact.side"
    : sideGap(props.data.layout, i, props.speaker).toLeft
      ? "exact.side_left"
      : "exact.side_right";

const setSpot = (i: number, spot: Partial<Spot>) =>
  emit("change", (p) => moveSpeaker(p, i, spot));
const setRear = (i: number, gap: number) =>
  setSpot(i, { y: gap + props.speaker.depth / 2 });
function setSide(i: number, gap: number) {
  const from = gap + props.speaker.width / 2;
  const { toLeft } = sideGap(props.data.layout, i, props.speaker);
  setSpot(i, { x: toLeft ? from : props.data.layout.room.width - from });
}
const setHeight = (height?: number) =>
  emit("change", (p) => ({ ...p, layout: { ...p.layout, height } }));
const setSeat = (to: Partial<{ x: number; y: number }>) =>
  emit("change", (p) => ({
    ...p,
    mainPlace: undefined,
    layout: { ...p.layout, seat: { ...p.layout.seat, ...to } },
  }));
const setMirrored = (on: boolean) =>
  emit("change", (p) => ({
    ...p,
    mirrored: on,
    layout: on ? mirrored(p.layout, 0) : p.layout,
  }));
</script>
