<template>
  <fieldset class="m-0 flex min-w-0 flex-col gap-2 border-0 p-0">
    <legend class="mb-1 text-sm font-medium">
      {{ $t("equalizer.house.bedtime.choices", [MAX_CHOICES]) }}
    </legend>
    <ul v-if="choices.length" class="m-0 flex list-none flex-col gap-2 p-0">
      <li
        v-for="(c, i) in choices"
        :key="c.uri"
        class="flex flex-col gap-2 rounded-md border p-2"
      >
        <div class="flex items-center gap-2">
          <span class="min-w-0 flex-1 truncate text-sm font-medium">
            {{ i + 1 }}. {{ c.name }}
          </span>
          <span class="shrink-0 text-xs text-muted-foreground">
            {{ $t(`equalizer.house.bedtime.type_${c.mediaType}`) }}
          </span>
          <Button
            variant="ghost"
            size="icon"
            class="size-11 shrink-0"
            :aria-label="$t('equalizer.house.bedtime.choice_remove', [c.name])"
            @click="choices = choices.filter((_, at) => at !== i)"
          >
            <X class="size-4" />
          </Button>
        </div>
        <p
          v-if="access(setup, c) === 'no'"
          class="m-0 flex items-start gap-1.5 text-xs text-amber-600 dark:text-amber-400"
        >
          <TriangleAlert class="mt-px size-3.5 shrink-0" />
          {{ $t("equalizer.house.bedtime.cannot_play", [playsAsName(setup)]) }}
        </p>
        <NativeSelect
          v-if="howsFor(c.mediaType).length > 1"
          :model-value="c.how"
          class="h-11 w-full"
          :aria-label="$t('equalizer.house.bedtime.how_of', [c.name])"
          @update:model-value="setHow(i, String($event) as How)"
        >
          <NativeSelectOption
            v-for="h in howsFor(c.mediaType)"
            :key="h"
            :value="h"
          >
            {{ howText(c.mediaType, h) }}
          </NativeSelectOption>
        </NativeSelect>
        <p v-else class="m-0 text-xs text-muted-foreground">
          {{ howText(c.mediaType, c.how) }}
        </p>
        <p v-if="c.how === 'new'" class="m-0 text-xs text-muted-foreground">
          {{ $t(`equalizer.house.bedtime.how_new_help${suffix(c.mediaType)}`) }}
        </p>
      </li>
    </ul>
    <ChoicePicker
      v-if="choices.length < MAX_CHOICES"
      :taken="choices.map((c) => c.uri)"
      @pick="add"
    />
  </fieldset>

  <label
    class="flex flex-col gap-1 text-sm"
    :class="{ 'opacity-50': choices.length < 2 }"
  >
    <span class="font-medium">{{ $t("equalizer.house.bedtime.order") }}</span>
    <NativeSelect
      :model-value="choices.length < 2 ? 'first' : order"
      class="h-11 w-full"
      :disabled="choices.length < 2"
      @update:model-value="order = String($event) as Order"
    >
      <NativeSelectOption v-for="o in ORDERS" :key="o" :value="o">
        {{ $t(`equalizer.house.bedtime.order_${o}`) }}
      </NativeSelectOption>
    </NativeSelect>
    <span class="text-xs text-muted-foreground">{{
      $t(`equalizer.house.bedtime.order_${order}_help`)
    }}</span>
  </label>
</template>

<script setup lang="ts">
// The choices of a bedtime setup in the editor: what can play, how each one starts, a warning
// when one cannot play for the user it plays as, and which one plays tonight.
// Claude AI, 2026-12-21.
import { Button } from "@/components/ui/button";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import type { MediaType } from "@/plugins/api/interfaces";
import { $t } from "@/plugins/i18n";
import { TriangleAlert, X } from "@lucide/vue";
import ChoicePicker, { type Found } from "./ChoicePicker.vue";
import {
  howsFor,
  MAX_CHOICES,
  ORDERS,
  type Bedtime,
  type BedtimeChoice,
  type How,
  type Order,
} from "./data";
import { useChoiceAccess } from "./useChoiceAccess";

/** the setup being edited, for who it plays as */
defineProps<{ setup: Bedtime }>();
const choices = defineModel<BedtimeChoice[]>("choices", { required: true });
const order = defineModel<Order>("order", { required: true });
const { access, playsAsName } = useChoiceAccess();

function add(item: Found) {
  if (choices.value.length >= MAX_CHOICES) return;
  choices.value = [
    ...choices.value,
    {
      ...item,
      how: howsFor(item.mediaType)[0],
      lastTrack: null,
      started: [],
    },
  ];
}

const setHow = (i: number, how: How) =>
  (choices.value = choices.value.map((c, at) =>
    at === i ? { ...c, how } : c,
  ));

const SUFFIX: Partial<Record<MediaType, string>> = {
  podcast: "_podcast",
  radio: "_radio",
};
const suffix = (type: MediaType) => SUFFIX[type] ?? "";
const howText = (type: MediaType, how: How) =>
  $t(`equalizer.house.bedtime.how_${how}${suffix(type)}`);
</script>
