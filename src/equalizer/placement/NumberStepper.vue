<template>
  <div class="flex items-center justify-between gap-3">
    <label :for="id" class="min-w-0 text-sm">{{ label }}</label>
    <div class="flex shrink-0 items-center gap-1">
      <Button
        variant="secondary"
        size="icon"
        class="size-9 rounded-full pointer-coarse:size-11"
        :disabled="modelValue !== undefined && modelValue <= min"
        :aria-label="pt('number.less', [label])"
        @click="nudge(-step)"
      >
        <Minus class="size-4" />
      </Button>
      <div class="relative">
        <Input
          :id="id"
          type="number"
          inputmode="decimal"
          class="w-[92px] [appearance:textfield] pr-8 text-right tabular-nums [&::-webkit-inner-spin-button]:appearance-none"
          :class="{ 'pr-5': unit === '°' }"
          :model-value="modelValue ?? ''"
          :placeholder="placeholder"
          :min="min"
          :max="max"
          :step="1"
          @change="typed"
        />
        <span
          class="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-muted-foreground"
          >{{ unit }}</span
        >
      </div>
      <Button
        variant="secondary"
        size="icon"
        class="size-9 rounded-full pointer-coarse:size-11"
        :disabled="modelValue !== undefined && modelValue >= max"
        :aria-label="pt('number.more', [label])"
        @click="nudge(step)"
      >
        <Plus class="size-4" />
      </Button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Minus, Plus } from "@lucide/vue";
import { useId } from "vue";
import { clamp } from "./layout";
import { pt } from "./text";

const props = withDefaults(
  defineProps<{
    label: string;
    /** left out: not known, and may stay so */
    modelValue?: number;
    min: number;
    max: number;
    /** where plus and minus begin when nothing is known */
    from?: number;
    step?: number;
    unit?: string;
    placeholder?: string;
  }>(),
  {
    modelValue: undefined,
    from: undefined,
    step: 5,
    unit: "cm",
    placeholder: "",
  },
);
const emit = defineEmits<{ change: [value: number | undefined] }>();
const id = useId();

function nudge(by: number) {
  const now = props.modelValue ?? props.from ?? props.min;
  // the first tap on an empty field shows the usual size
  const next = props.modelValue === undefined ? now : now + by;
  emit("change", clamp(next, props.min, props.max));
}
function typed(e: Event) {
  const input = e.target as HTMLInputElement;
  const value = input.valueAsNumber;
  if (Number.isFinite(value)) {
    const next = clamp(Math.round(value), props.min, props.max);
    input.value = String(next);
    emit("change", next);
  } else if (props.modelValue !== undefined && props.from !== undefined) {
    emit("change", undefined);
  } else {
    input.value = String(props.modelValue ?? "");
  }
}
</script>
