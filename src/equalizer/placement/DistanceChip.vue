<template>
  <g
    :transform="`translate(${x} ${y})`"
    :class="STATUS_CLASS[status]"
    class="pointer-events-none"
  >
    <rect
      :x="-width / 2"
      y="-10"
      :width="width"
      height="20"
      rx="10"
      class="fill-card stroke-current"
    />
    <path
      :d="MARKS[status]"
      :transform="`translate(${-width / 2 + 11} 0)`"
      fill="none"
      class="stroke-current"
      stroke-width="1.8"
      stroke-linecap="round"
      stroke-linejoin="round"
    />
    <text
      :x="8"
      y="4"
      text-anchor="middle"
      class="fill-foreground text-[11px] font-semibold tabular-nums"
    >
      {{ text }}
    </text>
  </g>
</template>

<script setup lang="ts">
import { computed } from "vue";
import type { Status } from "./layout";
import { STATUS_CLASS } from "./sentences";

const props = defineProps<{
  x: number;
  y: number;
  text: string;
  status: Status;
}>();
const MARKS: Record<Status, string> = {
  ok: "M-3.5 0L-1 3L4 -3",
  near: "M0 -4V1M0 4V4.1",
  off: "M-3 -3L3 3M3 -3L-3 3",
  free: "M-3 0H3",
};
const width = computed(() => props.text.length * 6.4 + 26);
</script>
