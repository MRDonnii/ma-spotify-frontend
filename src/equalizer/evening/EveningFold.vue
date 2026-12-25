<template>
  <Collapsible v-model:open="open" class="rounded-md border">
    <CollapsibleTrigger
      class="flex min-h-14 w-full items-center gap-3 rounded-md px-3 py-2 text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
    >
      <span class="min-w-0 flex-1">
        <span class="block text-base font-bold">{{ title }}</span>
        <span class="block text-xs text-muted-foreground">{{ summary }}</span>
      </span>
      <ChevronDown
        class="size-5 shrink-0 transition-transform"
        :class="{ 'rotate-180': open }"
      />
    </CollapsibleTrigger>
    <CollapsibleContent force-mount>
      <div v-show="open" class="flex flex-col gap-4 px-3 pb-4 pt-1">
        <slot />
      </div>
    </CollapsibleContent>
  </Collapsible>
</template>

<script setup lang="ts">
// One part of evening mode's settings: what it is set to, and the settings when opened.
// Claude AI, 2026-12-20.
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { ChevronDown } from "@lucide/vue";

defineProps<{ title: string; summary: string }>();
const open = defineModel<boolean>("open", { default: false });
</script>
