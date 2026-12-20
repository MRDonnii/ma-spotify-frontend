<template>
  <li class="flex flex-col gap-2 border-b border-border py-3">
    <div class="flex items-baseline gap-3">
      <span class="min-w-0 flex-1 truncate font-medium">{{ player.name }}</span>
      <span
        v-if="view"
        class="flex shrink-0 items-center gap-1.5 text-sm font-semibold tabular-nums text-primary"
      >
        <Moon class="size-4" />{{ view.text }}
      </span>
      <span v-else class="shrink-0 text-xs text-muted-foreground">
        {{ $t(`equalizer.house.who.state.${state}`) }}
      </span>
    </div>
    <p v-if="view" class="m-0 text-xs text-muted-foreground" aria-live="polite">
      {{
        view.fade === null
          ? $t("equalizer.house.sleep.only_stops")
          : view.fadingNow
            ? $t("equalizer.house.sleep.fading_now")
            : $t("equalizer.house.sleep.will_fade", [view.fade])
      }}
    </p>
    <div class="flex flex-wrap items-center gap-2">
      <Button
        v-for="m in SLEEP_PRESETS"
        :key="m"
        size="sm"
        variant="outline"
        class="min-h-11 min-w-14"
        :disabled="busy || !player.available"
        @click="start(m)"
      >
        {{ $t("equalizer.house.sleep.minutes", [m]) }}
      </Button>
      <div class="flex items-center gap-1">
        <Input
          v-model="custom"
          type="number"
          inputmode="numeric"
          :min="MINUTES_RANGE.min"
          :max="MINUTES_RANGE.max"
          class="h-11 w-20"
          :aria-label="$t('equalizer.house.sleep.custom_of', [player.name])"
          :placeholder="$t('equalizer.house.sleep.custom')"
          @keydown.enter="startCustom"
        />
        <Button
          size="sm"
          variant="secondary"
          class="min-h-11"
          :disabled="busy || !player.available || cleanMinutes(custom) === null"
          @click="startCustom"
        >
          {{ $t("equalizer.house.sleep.start") }}
        </Button>
      </div>
      <Button
        v-if="view"
        size="sm"
        variant="ghost"
        class="min-h-11"
        :disabled="busy"
        @click="stop"
      >
        <X class="size-4" />{{ $t("equalizer.house.sleep.stop") }}
      </Button>
    </div>
  </li>
</template>

<script setup lang="ts">
// One room's sleep timer: quick choices, minutes of your own, the countdown and stop.
// Claude AI, 2026-12-20.
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { Player } from "@/plugins/api/interfaces";
import { Moon, X } from "@lucide/vue";
import { computed, ref } from "vue";
import { roomState } from "../who/rooms";
import { startSleep, stopSleep } from "./run";
import { cleanMinutes, MINUTES_RANGE, SLEEP_PRESETS } from "./timer";
import type { SleepView } from "./useSleepClock";

const props = defineProps<{ player: Player; view: SleepView | null }>();
const busy = ref(false);
const custom = ref<string | number>("");
const state = computed(() => roomState(props.player));

async function start(minutes: number) {
  busy.value = true;
  await startSleep(props.player.player_id, minutes);
  busy.value = false;
}
async function startCustom() {
  const m = cleanMinutes(custom.value);
  if (m === null) return;
  await start(m);
  custom.value = "";
}
async function stop() {
  busy.value = true;
  await stopSleep(props.player.player_id);
  busy.value = false;
}
</script>
