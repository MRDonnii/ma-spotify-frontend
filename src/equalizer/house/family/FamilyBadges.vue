<template>
  <span class="inline-flex shrink-0 -space-x-1" :aria-label="label" role="img">
    <span
      v-for="b in badges"
      :key="b.user"
      class="inline-flex items-center justify-center rounded-full font-bold text-white ring-2 ring-background"
      :class="small ? 'size-5 text-[10px]' : 'size-6 text-[11px]'"
      :style="{ background: b.colour }"
      :title="b.name"
      aria-hidden="true"
    >
      {{ b.initial }}
    </span>
  </span>
</template>

<script setup lang="ts">
// The small round letters that say whose an item is. Claude AI, 2026-12-21.
import { computed } from "vue";

export interface Badge {
  user: string;
  colour: string;
  initial: string;
  name: string;
}

const props = defineProps<{ badges: Badge[]; small?: boolean }>();
const label = computed(() => props.badges.map((b) => b.name).join(", "));
</script>
