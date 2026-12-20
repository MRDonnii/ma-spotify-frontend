<template>
  <div class="flex flex-col gap-2">
    <NumberStepper
      :label="pt('size.width')"
      :model-value="Math.round(room.width)"
      v-bind="ROOM_LIMITS"
      :step="10"
      @change="$event && set({ width: $event })"
    />
    <NumberStepper
      :label="pt('size.length')"
      :model-value="Math.round(room.length)"
      v-bind="ROOM_LIMITS"
      :step="10"
      @change="$event && set({ length: $event })"
    />
    <NumberStepper
      :label="pt('size.height')"
      :model-value="room.height"
      v-bind="CEILING_LIMITS"
      :from="240"
      placeholder="–"
      @change="set({ height: $event })"
    />
    <p class="m-0 text-xs text-muted-foreground">{{ pt("size.help") }}</p>
  </div>
</template>

<script setup lang="ts">
import { CEILING_LIMITS, ROOM_LIMITS, type RoomSize as Size } from "./layout";
import NumberStepper from "./NumberStepper.vue";
import { pt } from "./text";

const props = defineProps<{ room: Size }>();
const emit = defineEmits<{ change: [room: Size] }>();
const set = (size: Partial<Size>) => emit("change", { ...props.room, ...size });
</script>
