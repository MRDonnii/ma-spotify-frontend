<template>
  <div
    role="alert"
    class="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm"
  >
    <p class="m-0 font-semibold text-destructive">
      {{ $t(`equalizer.measure.mic_problem.${problem}`) }}
    </p>
    <p class="m-0 mt-1">
      {{ $t(`equalizer.measure.mic_problem.${problem}_help`) }}
    </p>
    <p v-if="detail" class="m-0 mt-1 text-xs break-words text-muted-foreground">
      {{ detail }}
    </p>
  </div>
</template>

<script setup lang="ts">
// Why the microphone does not work and what to do. Claude AI, 2026-12-20.
import { $t } from "@/plugins/i18n";
import type { MicProblem } from "./recorder";

defineProps<{ problem: MicProblem; detail?: string }>();
</script>
