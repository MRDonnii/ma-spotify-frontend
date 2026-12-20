<template>
  <section
    class="flex flex-col gap-4 rounded-lg border bg-card p-4 max-[600px]:p-3"
  >
    <div>
      <h2 class="m-0 text-lg font-bold">{{ pt("surfaces.title") }}</h2>
      <p class="m-0 mt-0.5 text-sm text-muted-foreground">
        {{ pt("surfaces.help") }}
      </p>
    </div>
    <ChoiceRow
      v-for="name in NAMES"
      :key="name"
      :label="pt(`surfaces.${name}`)"
      :model-value="data.surfaces[name]"
      :options="options[name]"
      @update:model-value="
        (v) => emit('change', { ...data.surfaces, [name]: v } as Surfaces)
      "
    />
    <div
      v-if="verdict.hardness"
      class="flex items-start gap-3 rounded-md bg-muted p-3"
      role="status"
    >
      <AudioWaveform class="mt-0.5 size-5 shrink-0 text-primary" />
      <div class="text-sm">
        <p class="m-0 font-semibold">
          {{ pt(`surfaces.${verdict.hardness}`) }}
        </p>
        <p class="m-0">{{ $t(verdict.textKey) }}</p>
      </div>
    </div>
    <template v-if="advice.length">
      <h3 class="m-0 text-base font-bold">{{ pt("surfaces.advice") }}</h3>
      <ol class="m-0 flex list-none flex-col gap-3 p-0">
        <li v-for="(a, i) in advice" :key="a.kind" class="flex gap-3 text-sm">
          <span
            v-if="a.at"
            class="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-[5px] bg-amber-400 text-xs font-bold text-black"
            >{{ i + 1 }}</span
          >
          <Lightbulb
            v-else
            class="mt-0.5 size-5 shrink-0 text-amber-600 dark:text-amber-400"
          />
          <div>
            <p class="m-0 font-semibold">{{ $t(`${a.textKey}.title`) }}</p>
            <p class="m-0 text-muted-foreground">
              {{ $t(`${a.textKey}.text`) }}
            </p>
          </div>
        </li>
      </ol>
    </template>
    <p class="m-0 text-xs text-muted-foreground">{{ pt("surfaces.not_eq") }}</p>
  </section>
</template>

<script setup lang="ts">
// Floor, walls and ceiling: for advice and for what to expect. They never change the EQ: the
// microphone already hears what they do. Claude AI, 2026-12-20.
import { $t } from "@/plugins/i18n";
import { AudioWaveform, Lightbulb } from "@lucide/vue";
import { computed } from "vue";
import type { Advice } from "../roomplan/advice";
import { surfaceVerdict } from "../roomplan/surfaces";
import type { RoomPlan, Surfaces } from "../roomplan/types";
import ChoiceRow from "./ChoiceRow.vue";
import { SURFACE_KINDS, type Placement } from "./placementData";
import { pt } from "./text";

const props = defineProps<{
  data: Placement;
  plan: RoomPlan;
  /** numbered as in the drawing */
  advice: Advice[];
}>();
const emit = defineEmits<{ change: [surfaces: Surfaces] }>();

const NAMES = ["floor", "walls", "ceiling"] as const;
const options = computed(
  () =>
    Object.fromEntries(
      NAMES.map((name) => [
        name,
        SURFACE_KINDS[name].map((value) => ({
          value,
          label: pt(`surfaces.${name}_${value}`),
        })),
      ]),
    ) as Record<(typeof NAMES)[number], { value: string; label: string }[]>,
);
const verdict = computed(() =>
  surfaceVerdict({
    surfaces: props.data.surfaces,
    room: props.plan.room,
    furniture: props.plan.furniture,
  }),
);
</script>
