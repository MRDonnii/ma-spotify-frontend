<template>
  <form
    class="grid max-w-2xl gap-3 rounded-lg border p-4 sm:grid-cols-2"
    @submit.prevent="save"
  >
    <label class="flex flex-col gap-1 text-sm font-medium sm:col-span-2">
      {{ $t("equalizer.house.move.form_room") }}
      <NativeSelect
        :model-value="draft.room ?? ''"
        class="h-11 w-full"
        @update:model-value="draft.room = String($event ?? '') || null"
      >
        <NativeSelectOption value="">
          {{ $t("equalizer.house.move.form_room_any") }}
        </NativeSelectOption>
        <NativeSelectOption
          v-for="p in rooms"
          :key="p.player_id"
          :value="p.player_id"
        >
          {{ p.name }}
        </NativeSelectOption>
      </NativeSelect>
    </label>
    <label class="flex flex-col gap-1 text-sm font-medium">
      {{ $t("equalizer.house.move.form_empty") }}
      <Input
        v-model.number="draft.emptyMinutes"
        class="h-11"
        type="number"
        :min="EMPTY_RANGE.min"
        :max="EMPTY_RANGE.max"
      />
    </label>
    <label class="flex flex-col gap-1 text-sm font-medium">
      {{ $t("equalizer.house.move.form_gap") }}
      <Input
        v-model.number="draft.gapMinutes"
        class="h-11"
        type="number"
        :min="GAP_RANGE.min"
        :max="GAP_RANGE.max"
      />
    </label>
    <label class="flex flex-col gap-1 text-sm font-medium">
      {{ $t("equalizer.house.move.form_quiet_from") }}
      <Input v-model="draft.quietFrom" class="h-11" type="time" />
    </label>
    <label class="flex flex-col gap-1 text-sm font-medium">
      {{ $t("equalizer.house.move.form_quiet_to") }}
      <Input v-model="draft.quietTo" class="h-11" type="time" />
    </label>
    <div class="flex flex-wrap items-center gap-3 sm:col-span-2">
      <Button
        type="submit"
        class="min-h-11 max-sm:w-full"
        :disabled="!changed || saving"
      >
        {{ $t("equalizer.house.move.form_save") }}
      </Button>
      <span class="text-xs text-muted-foreground">
        {{ $t("equalizer.house.move.form_help") }}
      </span>
    </div>
  </form>
</template>

<script setup lang="ts">
// The settings the automation is made with. Saving changes nothing in the house; it only fills
// in the text to paste into Home Assistant. Claude AI, 2026-12-20.
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import { api } from "@/plugins/api";
import { $t } from "@/plugins/i18n";
import { computed, ref, watch } from "vue";
import { toast } from "vue-sonner";
import { sceneCandidates } from "../scenes/run";
import {
  EMPTY_RANGE,
  GAP_RANGE,
  moveSettings,
  readMove,
  updateMove,
  type MoveSettings,
} from "./settings";

const rooms = computed(() => sceneCandidates(api.players));
const draft = ref<MoveSettings>({ ...moveSettings.value });
watch(moveSettings, (s) => (draft.value = { ...s }));
const changed = computed(
  () =>
    JSON.stringify(readMove(draft.value)) !==
    JSON.stringify(moveSettings.value),
);

const saving = ref(false);
async function save() {
  saving.value = true;
  const next = readMove(draft.value);
  if (await updateMove((s) => ({ ...s, ...next })))
    toast.success($t("equalizer.house.move.form_saved"));
  saving.value = false;
}
</script>
