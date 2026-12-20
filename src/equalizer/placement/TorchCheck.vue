<template>
  <figure class="m-0 flex flex-col gap-2 rounded-md bg-muted p-3">
    <div class="flex justify-around gap-3">
      <div
        v-for="(p, i) in panels"
        :key="i"
        class="flex flex-col items-center gap-1"
      >
        <svg viewBox="0 0 92 64" class="h-20 w-auto" aria-hidden="true">
          <g fill="none" stroke-width="7" stroke-linecap="butt">
            <path
              v-for="(d, t) in THIRDS"
              :key="t"
              :d="d"
              :class="
                t === (i === 0 ? 2 : 0)
                  ? 'stroke-emerald-600'
                  : 'stroke-foreground/35'
              "
            />
          </g>
          <template v-if="p.dot">
            <path
              :d="`M${p.dot.x} ${p.dot.y}L46 62`"
              class="stroke-amber-500"
              stroke-width="1.5"
              stroke-dasharray="3 3"
            />
            <circle
              :cx="p.dot.x"
              :cy="p.dot.y"
              r="5.5"
              class="fill-amber-400 stroke-card"
              stroke-width="1.5"
            />
          </template>
        </svg>
        <span class="text-xs">{{
          pt(i === 0 ? "torch.left" : "torch.right")
        }}</span>
        <span
          class="flex items-center gap-1 text-xs"
          :class="STATUS_CLASS[p.ok ? 'ok' : 'near']"
        >
          <StatusIcon :status="p.ok ? 'ok' : 'near'" class="size-3.5" />
          {{ pt(`torch.${p.says}`) }}
        </span>
      </div>
    </div>
    <figcaption class="text-xs text-muted-foreground">
      {{ pt("torch.help") }}
    </figcaption>
  </figure>
</template>

<script setup lang="ts">
// The maker's check with a torch: a curved panel throws the light back to you from where it
// faces you, and that is to be its inner third. Calculated from the drawing. Claude AI.
import { computed } from "vue";
import { STATUS_CLASS } from "./sentences";
import StatusIcon from "./StatusIcon.vue";
import { pt } from "./text";

const props = defineProps<{
  /** how much the panel curves, degrees */
  spread: number;
  /** left and right: how many degrees farther in than the panel points you sit */
  angles: number[];
}>();

/** the curve, seen from above and drawn rounder than it is */
const R = 60;
const HALF = 38;
const onPanel = (share: number) => {
  const a = ((share * 2 - 1) * HALF * Math.PI) / 180;
  return { x: 46 + R * Math.sin(a), y: 25 - R * (1 - Math.cos(a)) };
};
const arc = (from: number, to: number) =>
  Array.from({ length: 9 }, (_, i) => onPanel(from + ((to - from) * i) / 8))
    .map((p, i) => `${i ? "L" : "M"}${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join("");
const THIRDS = [arc(0, 0.325), arc(0.342, 0.658), arc(0.675, 1)];

const panels = computed(() =>
  props.angles.map((angle, i) => {
    // 0 is the panel's outer edge, 1 its inner one
    const inner = 0.5 + angle / props.spread;
    const hit = inner >= 0 && inner <= 1;
    const ok = hit && inner >= 2 / 3;
    return {
      ok,
      says: ok ? "ok" : inner > 1 ? "turn_in" : "turn_out",
      dot: hit ? onPanel(i === 0 ? inner : 1 - inner) : null,
    };
  }),
);
</script>
