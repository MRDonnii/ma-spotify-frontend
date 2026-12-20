<template>
  <div class="flex flex-col gap-1.5">
    <span :id="id" class="text-sm font-semibold">{{ label }}</span>
    <!-- one row on a phone: it scrolls sideways -->
    <div
      class="-mx-1 flex gap-1.5 overflow-x-auto px-1 py-1 [scrollbar-width:none]"
      role="group"
      :aria-labelledby="id"
    >
      <Button
        v-for="o in options"
        :key="o.value"
        size="sm"
        :variant="o.value === modelValue ? 'default' : 'outline'"
        class="shrink-0 rounded-full"
        :aria-pressed="o.value === modelValue"
        @click="emit('update:modelValue', o.value)"
      >
        <Check v-if="o.value === modelValue" class="size-3.5" />
        {{ o.label }}
      </Button>
    </div>
  </div>
</template>

<script setup lang="ts" generic="T extends string">
import { Button } from "@/components/ui/button";
import { Check } from "@lucide/vue";
import { useId } from "vue";

defineProps<{
  label: string;
  modelValue: T;
  options: { value: T; label: string }[];
}>();
const emit = defineEmits<{ "update:modelValue": [value: T] }>();
const id = useId();
</script>
