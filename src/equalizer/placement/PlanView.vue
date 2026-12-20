<template>
  <div
    ref="box"
    class="w-full"
    role="img"
    :aria-label="pt('plan.label', [points?.length ?? 0])"
  >
    <RoomDrawing
      v-if="scale > 0"
      class="mx-auto"
      :plan="plan"
      :scale="scale"
      :pad="PAD"
      :speaker-size="speakerSize ?? DEFAULT_SIZE"
      :points="points"
      :current="current"
      :done="done"
    />
  </div>
</template>

<script setup lang="ts">
// The drawn room to look at, for the measuring page: "you are here, 3 of 5". Fills the width
// it is given, up to `maxHeight`. Claude AI, 2026-12-20.
import { useElementSize } from "@vueuse/core";
import { computed, ref } from "vue";
import type { Point, RoomPlan } from "../roomplan/types";
import RoomDrawing from "./RoomDrawing.vue";
import { pt } from "./text";

const props = withDefaults(
  defineProps<{
    plan: RoomPlan;
    points?: Point[];
    /** the point to go to now, from 0 */
    current?: number;
    /** the points that are done, from 0 */
    done?: number[];
    speakerSize?: { width: number; depth: number };
    maxHeight?: number;
  }>(),
  {
    points: undefined,
    current: undefined,
    done: undefined,
    speakerSize: undefined,
    maxHeight: 320,
  },
);
const PAD = 8;
const DEFAULT_SIZE = { width: 0.25, depth: 0.3 };
const box = ref<HTMLElement>();
const { width } = useElementSize(box);
const scale = computed(() =>
  Math.min(
    (width.value - PAD * 2) / props.plan.room.width,
    (props.maxHeight - PAD * 2) / props.plan.room.depth,
  ),
);
</script>
