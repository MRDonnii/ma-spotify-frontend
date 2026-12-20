<template>
  <section
    class="flex min-w-0 flex-col gap-3 rounded-lg border bg-card p-4"
    :aria-label="$t('equalizer.house.bedtime.suggest_title')"
  >
    <div class="flex flex-wrap items-center justify-between gap-2">
      <h3 class="m-0 flex items-center gap-2 text-base font-semibold">
        <Sparkles class="size-4" />
        {{ $t("equalizer.house.bedtime.suggest_title") }}
      </h3>
      <Button
        variant="secondary"
        class="min-h-11 max-sm:w-full"
        :disabled="!setup || loading"
        @click="refresh()"
      >
        <Spinner v-if="loading" class="size-4" />
        <RefreshCw v-else class="size-4" />
        {{ $t("equalizer.house.bedtime.suggest_refresh") }}
      </Button>
    </div>
    <p class="m-0 text-sm text-muted-foreground">{{ intro }}</p>

    <div class="flex flex-wrap gap-2">
      <NativeSelect
        v-if="setups.length > 1"
        :model-value="setupId"
        class="h-11 min-w-40 flex-1"
        :aria-label="$t('equalizer.house.bedtime.suggest_for_setup')"
        @update:model-value="setupId = String($event ?? '')"
      >
        <NativeSelectOption v-for="s in setups" :key="s.id" :value="s.id">
          {{ s.name }}
        </NativeSelectOption>
      </NativeSelect>
      <NativeSelect
        v-if="lists.length"
        :model-value="target ?? ''"
        class="h-11 min-w-40 flex-1"
        :aria-label="$t('equalizer.house.bedtime.suggest_target')"
        @update:model-value="setTarget(String($event ?? ''))"
      >
        <NativeSelectOption v-for="l in lists" :key="l.uri" :value="l.uri">
          {{ $t("equalizer.house.bedtime.suggest_into", [l.name]) }}
        </NativeSelectOption>
      </NativeSelect>
    </div>
    <p
      v-if="setup && !lists.length"
      class="m-0 text-xs text-amber-600 dark:text-amber-400"
    >
      {{ $t("equalizer.house.bedtime.suggest_no_lists") }}
    </p>

    <ul
      v-if="state.list.length"
      class="m-0 flex list-none flex-col divide-y divide-border p-0"
    >
      <SuggestionRow
        v-for="s in state.list"
        :key="s.key"
        :item="s"
        :can-add="!!target"
        :busy="busy === s.key"
        @listen="listen(s)"
        @add="add(s)"
        @decline="decline(s)"
      />
    </ul>
    <p
      v-else-if="!loading"
      class="m-0 rounded-md border border-dashed p-4 text-center text-sm text-muted-foreground"
    >
      {{
        state.at
          ? $t("equalizer.house.bedtime.suggest_empty")
          : $t("equalizer.house.bedtime.suggest_never")
      }}
    </p>
  </section>
</template>

<script setup lang="ts">
// "Suggestions for new stories": finds stories read aloud and fairy tales the family has not got
// yet, for a setup's child, and adds the good ones to a playlist. Claude AI, 2026-12-21.
import { Button } from "@/components/ui/button";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import { Spinner } from "@/components/ui/spinner";
import { $t } from "@/plugins/i18n";
import { RefreshCw, Sparkles } from "@lucide/vue";
import { computed, ref, watch } from "vue";
import type { Bedtime } from "./data";
import SuggestionRow from "./SuggestionRow.vue";
import { useSuggestions } from "./useSuggestions";

const props = defineProps<{ setups: Bedtime[] }>();

const setupId = ref(props.setups[0]?.id ?? "");
watch(
  () => props.setups.map((s) => s.id),
  (ids) => {
    if (!ids.includes(setupId.value)) setupId.value = ids[0] ?? "";
  },
);
const setup = computed(
  () => props.setups.find((s) => s.id === setupId.value) ?? null,
);
const {
  loading,
  busy,
  lists,
  state,
  how,
  target,
  nameOf,
  refresh,
  setTarget,
  decline,
  add,
  listen,
} = useSuggestions(setup);

const intro = computed(() => {
  const b = setup.value;
  if (!b) return "";
  const user = how.value?.user;
  return user
    ? $t("equalizer.house.bedtime.suggest_intro_for", [
        b.age,
        nameOf(user) ?? $t("equalizer.house.bedtime.play_as_other"),
      ])
    : $t("equalizer.house.bedtime.suggest_intro", [b.age]);
});
</script>
