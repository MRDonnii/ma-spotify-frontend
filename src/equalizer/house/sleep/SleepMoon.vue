<template>
  <DropdownMenu>
    <DropdownMenuTrigger as-child>
      <Button
        size="sm"
        :variant="view ? 'secondary' : 'ghost'"
        :aria-label="
          view
            ? $t('equalizer.house.sleep.moon_running', [name, view.text])
            : $t('equalizer.house.sleep.moon', [name])
        "
      >
        <Moon class="size-4" />
        <span v-if="view" class="tabular-nums">{{ view.text }}</span>
      </Button>
    </DropdownMenuTrigger>
    <DropdownMenuContent align="start" class="eq-touch">
      <DropdownMenuItem
        v-for="m in SLEEP_PRESETS"
        :key="m"
        @click="startSleep(playerId, m)"
      >
        {{ $t("equalizer.house.sleep.minutes", [m]) }}
      </DropdownMenuItem>
      <DropdownMenuItem as-child>
        <RouterLink :to="{ name: 'house', params: { section: 'sleep' } }">
          {{ $t("equalizer.house.sleep.other_time") }}
        </RouterLink>
      </DropdownMenuItem>
      <DropdownMenuItem v-if="view" @click="stopSleep(playerId)">
        {{ $t("equalizer.house.sleep.stop") }}
      </DropdownMenuItem>
    </DropdownMenuContent>
  </DropdownMenu>
</template>

<script setup lang="ts">
// A small moon on a room: start a sleep timer there, see how long is left, or end it.
// Claude AI, 2026-12-20.
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Moon } from "@lucide/vue";
import { computed } from "vue";
import { startSleep, startSleepRunner, stopSleep } from "./run";
import { SLEEP_PRESETS } from "./timer";
import { useSleepClock } from "./useSleepClock";

const props = defineProps<{ playerId: string; name: string }>();
startSleepRunner();
const { sleepOf } = useSleepClock();
const view = computed(() => sleepOf(props.playerId));
</script>
