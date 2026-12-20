<template>
  <component
    :is="ICONS[status]"
    class="size-4 shrink-0"
    :class="STATUS_CLASS[status]"
    :aria-label="pt(`status.${status}`)"
    role="img"
  />
</template>

<script setup lang="ts">
import { CircleCheck, CircleDashed, CircleX, TriangleAlert } from "@lucide/vue";
import type { Status } from "./layout";
import { STATUS_CLASS } from "./sentences";
import { pt } from "./text";

defineProps<{ status: Status }>();
const ICONS = {
  ok: CircleCheck,
  near: TriangleAlert,
  off: CircleX,
  free: CircleDashed,
};
</script>
