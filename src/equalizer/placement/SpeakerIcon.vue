<template>
  <svg
    viewBox="0 0 24 24"
    fill="none"
    class="stroke-current"
    stroke-width="1.6"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <path v-for="d in SHAPES[type]" :key="d" :d="d" />
  </svg>
</template>

<script setup lang="ts">
// Each kind of speaker from the front, so the types are told apart at a glance. Claude AI.
import type { SpeakerType } from "./catalogue";

defineProps<{ type: SpeakerType }>();
const ring = (x: number, y: number, r: number) =>
  `M${x - r} ${y}a${r} ${r} 0 1 0 ${r * 2} 0a${r} ${r} 0 1 0 ${-r * 2} 0`;
const SHAPES: Record<SpeakerType, string[]> = {
  floorstander: [
    "M8 2.5h8v19H8z",
    ring(12, 6, 1.2),
    ring(12, 11.5, 2.3),
    ring(12, 17, 2.3),
  ],
  "large-floorstander": [
    "M6 2h12v20H6z",
    ring(12, 5, 1.2),
    ring(12, 9.5, 2.2),
    ring(12, 16.5, 3.8),
  ],
  bookshelf: [
    "M8 3h8v11H8z",
    ring(12, 6, 1.1),
    ring(12, 10.4, 2.1),
    "M12 14v7M8.5 21.5h7",
  ],
  dipole: [
    "M8 2.5h8v13H8z",
    "M10 2.5v13M12 2.5v13M14 2.5v13",
    "M7 15.5h10v6H7z",
  ],
  "open-baffle": [
    "M5 3h14v17H5z",
    ring(12, 14, 4),
    ring(12, 6.6, 1.7),
    "M4 21.5h16",
  ],
  "all-in-one": [
    "M3 7h18v10.5H3z",
    ring(12, 12.2, 2.6),
    ring(6.5, 12.2, 1.5),
    ring(17.5, 12.2, 1.5),
  ],
  smart: [
    "M7.5 4.5h9c1.6 3 1.6 12 0 15h-9c-1.6-3-1.6-12 0-15z",
    "M9.5 8.5v.1M12 8.5v.1M14.5 8.5v.1M9.5 12v.1M12 12v.1M14.5 12v.1M9.5 15.5v.1M12 15.5v.1M14.5 15.5v.1",
  ],
  display: [
    "M3.5 4.5h17v11.5h-17z",
    "M8.5 16l-1.5 3.5h10L15.5 16",
    "M7 8h5M7 11h8",
  ],
  soundbar: [
    "M2 10h20v4.5H2z",
    ring(5.5, 12.2, 0.8),
    ring(18.5, 12.2, 0.8),
    "M9 12.2h6",
  ],
};
</script>
