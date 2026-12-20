<!-- The drawn room while measuring: the place to go to now, and those that are done.
  Claude AI, 2026-12-20. -->
<template>
  <PlanView
    v-if="plan"
    :plan="plan.plan"
    :points="plan.points.slice(0, index + 1)"
    :current="index"
    :done="[...Array(index).keys()]"
    :max-height="240"
  />
</template>

<script setup lang="ts">
import { computed } from "vue";
import { micPlan } from "./micPlan";
import PlanView from "./PlanView.vue";
import { savedPlacement } from "./usePlacements";

const props = defineProps<{ playerId: string; count: number; index: number }>();

const plan = computed(() => {
  const saved = savedPlacement(props.playerId);
  return saved && micPlan(saved, props.count);
});
</script>
