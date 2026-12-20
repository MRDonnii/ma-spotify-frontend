<template>
  <section class="flex min-w-0 flex-col gap-4 rounded-lg border bg-card p-4">
    <div class="flex flex-col gap-1">
      <h2 class="m-0 flex items-center gap-2 text-lg font-bold">
        <Moon class="size-5 text-primary" />
        {{ $t("equalizer.house.sleep.title") }}
      </h2>
      <p class="m-0 text-sm text-muted-foreground">
        {{ $t("equalizer.house.sleep.help") }}
      </p>
    </div>
    <p class="m-0 flex gap-2 rounded-md bg-muted/50 p-3 text-sm">
      <Info class="mt-0.5 size-4 shrink-0 text-muted-foreground" />
      {{ $t("equalizer.house.sleep.page_note") }}
    </p>
    <p v-if="!rooms.length" class="m-0 text-sm text-muted-foreground">
      {{ $t("equalizer.house.sleep.none") }}
    </p>
    <ul v-else class="m-0 flex list-none flex-col p-0">
      <SleepRow
        v-for="r in rooms"
        :key="r.player.player_id"
        :player="r.player"
        :view="sleepOf(r.player.player_id)"
      />
    </ul>
    <div class="flex flex-col gap-2">
      <h3 class="m-0 text-sm font-semibold">
        {{ $t("equalizer.house.sleep.ha_title") }}
      </h3>
      <p class="m-0 text-sm text-muted-foreground">
        {{ $t("equalizer.house.sleep.ha_help", [SLEEP_BLUEPRINT_PATH]) }}
      </p>
      <Button
        variant="secondary"
        class="min-h-11 self-start max-sm:w-full"
        @click="saveBlueprint"
      >
        <Download class="size-4" />{{ $t("equalizer.house.sleep.blueprint") }}
      </Button>
    </div>
  </section>
</template>

<script setup lang="ts">
// The sleep timers of all rooms: start one, see the countdown, end it, or let Home Assistant
// run it. Claude AI, 2026-12-20.
import { Button } from "@/components/ui/button";
import { api } from "@/plugins/api";
import { $t } from "@/plugins/i18n";
import { Download, Info, Moon } from "@lucide/vue";
import { computed } from "vue";
import { toast } from "vue-sonner";
import { downloadText } from "../../download";
import { whoRooms } from "../who/rooms";
import blueprint from "./homeassistant/sleep-timer.yaml?raw";
import { startSleepRunner } from "./run";
import SleepRow from "./SleepRow.vue";
import { useSleepClock } from "./useSleepClock";

const SLEEP_BLUEPRINT_PATH = "music_assistant/sleep-timer.yaml";
startSleepRunner();
const { sleepOf } = useSleepClock();
// the rooms as "who plays where" has them: what plays first, groups as one room
const rooms = computed(() =>
  whoRooms(api.players).filter((r) => r.state !== "unavailable"),
);

function saveBlueprint() {
  downloadText("sleep-timer.yaml", blueprint);
  toast.success($t("equalizer.house.sleep.blueprint_saved"));
}
</script>
