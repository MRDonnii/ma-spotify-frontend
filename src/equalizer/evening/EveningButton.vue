<template>
  <TooltipProvider :delay-duration="200">
    <Tooltip>
      <TooltipTrigger as-child>
        <Button
          variant="overlay"
          :data-active="on || undefined"
          :aria-pressed="on"
          :aria-label="$t('equalizer.evening.title')"
          :disabled="switching || (!!note && !on)"
          @click="emit('toggle')"
        >
          <Spinner v-if="switching" class="size-4" />
          <MoonStar v-else />
          <span>{{
            switching
              ? $t("equalizer.evening.switching")
              : $t("equalizer.evening.short")
          }}</span>
        </Button>
      </TooltipTrigger>
      <TooltipContent side="bottom" class="z-[10001] max-w-[260px]">
        <p class="font-medium">
          {{ $t(`equalizer.evening.${on ? "tip_on" : "tip_off"}`, [name]) }}
        </p>
        <p class="mt-1 opacity-80">
          {{
            note
              ? $t(`equalizer.evening.group_${note}`)
              : $t("equalizer.evening.break")
          }}
        </p>
      </TooltipContent>
    </Tooltip>
  </TooltipProvider>
</template>

<script setup lang="ts">
// Evening mode on the full-screen player, where there is room for a button of its own.
// Claude AI, 2026-12-20.
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { $t } from "@/plugins/i18n";
import { MoonStar } from "@lucide/vue";
import type { GroupNote } from "../speakers";

defineProps<{
  name: string;
  on: boolean;
  switching: boolean;
  /** why the speaker runs no DSP now */
  note: GroupNote;
}>();
const emit = defineEmits<{ toggle: [] }>();
</script>
