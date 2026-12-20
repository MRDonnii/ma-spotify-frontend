<template>
  <Button as-child variant="secondary">
    <RouterLink
      :to="{ name: 'equalizer-placement', params: { playerId } }"
      class="no-underline"
    >
      <Armchair class="size-4" />{{ pt("link") }}
    </RouterLink>
  </Button>
</template>

<script setup lang="ts">
// The way from a room's equalizer to its placement guide; the guide itself is loaded when it
// is opened. Claude AI, 2026-12-20.
import { Button } from "@/components/ui/button";
import { Armchair } from "@lucide/vue";
import { pt } from "./text";

defineProps<{ playerId: string }>();
</script>
