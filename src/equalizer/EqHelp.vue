<template>
  <Collapsible v-model:open="open" class="rounded-md border">
    <CollapsibleTrigger
      class="flex w-full items-center gap-2 px-3 py-2 text-left text-sm"
    >
      <CircleHelp class="size-4 shrink-0 text-muted-foreground" />
      <span class="flex-1">{{ $t(`equalizer.help.title_${topics[0]}`) }}</span>
      <ChevronDown
        class="size-4 shrink-0 transition-transform"
        :class="{ 'rotate-180': open }"
      />
    </CollapsibleTrigger>
    <CollapsibleContent>
      <div class="flex flex-col gap-2 px-3 pb-3 text-sm">
        <p v-for="topic in topics" :key="topic" class="m-0">
          {{ $t(`equalizer.help.${topic}`) }}
        </p>
      </div>
    </CollapsibleContent>
  </Collapsible>
</template>

<script setup lang="ts">
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { $t } from "@/plugins/i18n";
import { ChevronDown, CircleHelp } from "@lucide/vue";
import { ref } from "vue";

type Topic =
  | "hold"
  | "noise"
  | "curve"
  | "good"
  | "words"
  | "words_band"
  | "words_level"
  | "words_types";
defineProps<{ topics: Topic[] }>();
const open = ref(false);
</script>
