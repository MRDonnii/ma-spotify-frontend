<template>
  <div class="flex flex-col items-start gap-2 rounded-md border p-3 text-sm">
    <p class="m-0">{{ $t("equalizer.moves.same_room") }}</p>
    <Button variant="secondary" size="sm" @click="emit('start')">
      <Move class="size-4" />
      {{ $t("equalizer.moves.same_room_button") }}
    </Button>
  </div>
</template>

<script setup lang="ts">
// "The speaker has moved" is for another room; within one room there is a better way.
import { Button } from "@/components/ui/button";
import { $t } from "@/plugins/i18n";
import { Move } from "@lucide/vue";

const emit = defineEmits<{ start: [] }>();
</script>
