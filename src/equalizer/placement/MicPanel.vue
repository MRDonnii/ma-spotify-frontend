<template>
  <section
    class="flex flex-col gap-4 rounded-lg border bg-card p-4 max-[600px]:p-3"
  >
    <div>
      <h2 class="m-0 text-lg font-bold">{{ pt("mics.title") }}</h2>
      <p class="m-0 mt-0.5 text-sm text-muted-foreground">
        {{ pt("mics.help") }}
      </p>
    </div>
    <ChoiceRow
      :label="pt('mics.use')"
      :model-value="data.everywhere ? 'everywhere' : 'seat'"
      :options="[
        { value: 'seat', label: pt('mics.seat') },
        { value: 'everywhere', label: pt('mics.everywhere') },
      ]"
      @update:model-value="
        (v) =>
          emit('change', (p) => ({
            ...p,
            everywhere: v === 'everywhere',
            mics: {},
          }))
      "
    />
    <NumberStepper
      :label="pt('mics.count')"
      :model-value="mics.count"
      :min="1"
      :max="MAX_MICS"
      :step="1"
      unit=""
      @change="(micCount) => emit('change', (p) => ({ ...p, micCount }))"
    />
    <div class="flex items-start gap-2 rounded-md bg-muted p-3 text-sm">
      <Sparkles class="mt-0.5 size-4 shrink-0 text-primary" />
      <div class="min-w-0 flex-1">
        <p class="m-0 font-semibold">
          {{ pt("mics.recommended", [mics.recommended.count]) }}
        </p>
        <p class="m-0">{{ $t(mics.recommended.reasonKey) }}</p>
        <Button
          v-if="mics.count !== mics.recommended.count"
          size="sm"
          variant="outline"
          class="mt-2"
          @click="
            emit('change', (p) => ({ ...p, micCount: mics.recommended.count }))
          "
        >
          {{ pt("mics.use_recommended", [mics.recommended.count]) }}
        </Button>
      </div>
    </div>

    <ol class="m-0 flex list-none flex-col divide-y divide-border p-0">
      <li v-for="(p, i) in mics.points" :key="i" class="flex gap-3 py-2.5">
        <span
          class="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-bold text-primary-foreground"
          >{{ i + 1 }}</span
        >
        <div class="min-w-0 text-sm">
          <p class="m-0 font-medium">{{ textOf(p) }}</p>
          <p class="m-0 text-xs text-muted-foreground">
            {{ p.moved ? pt("mics.moved") : $t(p.reasonKey) }}
          </p>
        </div>
      </li>
    </ol>
    <p v-if="mics.points.length < mics.count" class="m-0 text-sm">
      {{ pt("mics.no_space") }}
    </p>
    <Button
      v-if="Object.keys(data.mics).length"
      variant="secondary"
      class="self-start"
      @click="emit('change', (p) => ({ ...p, mics: {} }))"
    >
      <RotateCcw class="size-4" />{{ pt("mics.reset") }}
    </Button>
    <p class="m-0 text-xs text-muted-foreground">{{ pt("mics.order") }}</p>
  </section>
</template>

<script setup lang="ts">
import { Button } from "@/components/ui/button";
import { $t } from "@/plugins/i18n";
import { RotateCcw, Sparkles } from "@lucide/vue";
import ChoiceRow from "./ChoiceRow.vue";
import type { MicPlan } from "./micPlan";
import { micText } from "./micText";
import NumberStepper from "./NumberStepper.vue";
import { MAX_MICS, type Placement } from "./placementData";
import { pt } from "./text";

const props = defineProps<{ data: Placement; mics: MicPlan }>();
const emit = defineEmits<{ change: [how: (p: Placement) => Placement] }>();
const textOf = (p: MicPlan["points"][number]) => micText(p, props.data);
</script>
