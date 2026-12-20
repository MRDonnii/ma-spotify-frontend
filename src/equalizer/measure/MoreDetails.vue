<template>
  <!-- figures for those who want them -->
  <details class="text-xs text-muted-foreground">
    <summary class="cursor-pointer py-2">
      {{ $t("equalizer.measure.details") }}
    </summary>
    <slot />
  </details>
</template>

<script setup lang="ts">
import { $t } from "@/plugins/i18n";
</script>
