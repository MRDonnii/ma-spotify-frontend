<template>
  <div class="flex min-w-0 flex-col gap-8">
    <section class="flex min-w-0 flex-col gap-3">
      <h2 class="m-0 text-lg font-bold">
        {{ $t("equalizer.house.move.now_title") }}
      </h2>
      <p class="m-0 max-w-prose text-sm text-muted-foreground">
        {{ $t("equalizer.house.move.now_help") }}
      </p>
      <label class="flex max-w-sm flex-col gap-1 text-sm font-medium">
        {{ $t("equalizer.house.move.to_room") }}
        <NativeSelect
          :model-value="here ?? ''"
          class="h-11 w-full"
          @update:model-value="here = String($event ?? '') || null"
        >
          <NativeSelectOption value="" disabled>
            {{ $t("equalizer.house.move.pick_room") }}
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
      <MoveHere v-if="here" :key="here" :player-id="here" />
      <p v-if="here && !hasSources" class="m-0 text-sm text-muted-foreground">
        {{ $t("equalizer.house.move.nothing") }}
      </p>
    </section>

    <section class="flex min-w-0 flex-col gap-3">
      <h2 class="m-0 text-lg font-bold">
        {{ $t("equalizer.house.move.auto_title") }}
      </h2>
      <p class="m-0 max-w-prose text-sm text-muted-foreground">
        {{ $t("equalizer.house.move.auto_help") }}
      </p>
      <ul class="m-0 flex max-w-prose flex-col gap-1 pl-5 text-sm">
        <li v-for="n in RULES" :key="n">
          {{ $t(`equalizer.house.move.rule_${n}`) }}
        </li>
      </ul>
      <MoveForm />
      <MoveHomeAssistant />
    </section>
  </div>
</template>

<script setup lang="ts">
// Moving the music: now, to a room picked here, and by itself when someone walks into a room
// (a Home Assistant blueprint). Claude AI, 2026-12-20.
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import { api } from "@/plugins/api";
import { store } from "@/plugins/store";
import { computed, ref } from "vue";
import { sceneCandidates } from "../scenes/run";
import MoveForm from "./MoveForm.vue";
import MoveHere from "./MoveHere.vue";
import MoveHomeAssistant from "./MoveHomeAssistant.vue";
import { moveSources } from "./sources";

const RULES = 5;
const rooms = computed(() => sceneCandidates(api.players));
const here = ref<string | null>(
  rooms.value.find((p) => p.player_id === store.activePlayerId)?.player_id ??
    null,
);
const hasSources = computed(() => {
  const target = here.value ? api.players[here.value] : undefined;
  return !!target && moveSources(target, api.players).length > 0;
});
</script>
