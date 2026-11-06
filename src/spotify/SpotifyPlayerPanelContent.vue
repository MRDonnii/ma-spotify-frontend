<template>
  <!-- same panel body, two homes: docked in the right panel on wide screens,
       otherwise the upstream popout. PlayerSelect only swaps its
       PopoverContent import for this, so its template rebases untouched. -->
  <Teleport v-if="docked" defer to="#sp-players-panel">
    <div class="sp-docked-players flex min-h-0 flex-1 flex-col">
      <slot></slot>
    </div>
  </Teleport>
  <PopoverContent v-else v-bind="$attrs">
    <slot></slot>
  </PopoverContent>
</template>

<script setup lang="ts">
import { PopoverContent } from "@/components/ui/popover";
import { computed } from "vue";
import { sidePanelTab } from "./panel";

defineOptions({ inheritAttrs: false });

const docked = computed(() => sidePanelTab.value === "players");
</script>

<style>
/* the right panel has its own title and close button; only the options menu
   of the popout's header stays, beside them */
.sp-docked-players > [data-panel-drag-region]:not(.panel-drag-handle) {
  position: absolute;
  top: 12px;
  right: 48px;
  z-index: 30;
  padding: 0 !important;
  border: 0 !important;
}
.sp-docked-players > [data-panel-drag-region] h2,
.sp-docked-players > .panel-drag-handle {
  display: none !important;
}
</style>
