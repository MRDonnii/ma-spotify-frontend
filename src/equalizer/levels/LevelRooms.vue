<template>
  <div class="flex min-w-0 flex-col gap-4">
    <ul class="m-0 flex list-none flex-col gap-2 p-0">
      <li v-for="r in rooms" :key="r.player.player_id">
        <button
          type="button"
          class="flex min-h-14 w-full items-center gap-3 rounded-md border px-3 py-2 text-left hover:bg-muted/50 focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-60"
          :disabled="!!r.why"
          @click="flow.choose(r.player.player_id)"
        >
          <CircleCheck v-if="r.check" class="size-5 shrink-0 text-primary" />
          <Circle v-else class="size-5 shrink-0 text-muted-foreground" />
          <span class="min-w-0 flex-1">
            <span class="block truncate text-base font-semibold">{{
              r.player.name
            }}</span>
            <span
              class="block text-xs"
              :class="
                r.warn
                  ? 'text-amber-600 dark:text-amber-400'
                  : 'text-muted-foreground'
              "
              >{{ r.text }}</span
            >
          </span>
          <ChevronRight
            v-if="!r.why"
            class="size-5 shrink-0 text-muted-foreground"
          />
        </button>
      </li>
    </ul>
    <p v-if="repeatTip" class="m-0 rounded-md bg-muted/50 p-3 text-sm">
      {{ repeatTip }}
    </p>
    <DialogFooter class="gap-2">
      <Button variant="ghost" @click="flow.step = 'setup'">{{
        $t("equalizer.measure.back")
      }}</Button>
      <Button class="eq-big" :disabled="!flow.begun" @click="emit('done')">{{
        $t("equalizer.levels.see_result")
      }}</Button>
    </DialogFooter>
  </div>
</template>

<script setup lang="ts">
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import { api } from "@/plugins/api";
import { $t } from "@/plugins/i18n";
import { ChevronRight, Circle, CircleCheck } from "@lucide/vue";
import { computed } from "vue";
import { eqCandidates } from "../speakers";
import { blocked } from "./blocked";
import { decibel } from "./format";
import type { LevelCheckFlow } from "./useLevelCheck";
import { useLevels } from "./useLevels";
import { volumeBy } from "./volumeHold";

const flow = defineModel<LevelCheckFlow>("flow", { required: true });
const emit = defineEmits<{ done: [] }>();
const { state } = useLevels();

/** A second check of a room within this shows that the numbers hold, dB. */
const SAME_DB = 1.5;

const rooms = computed(() =>
  eqCandidates(Object.values(api.players)).map((player) => {
    const check = state.value.checks[player.player_id];
    const why = blocked(player);
    const other = volumeBy(player) === "other";
    let text = $t("equalizer.levels.not_yet");
    let warn = !!why;
    if (why) text = $t(`equalizer.levels.blocked.${why}`);
    else if (check?.repeat !== undefined) {
      warn = Math.abs(check.repeat) > SAME_DB;
      text = $t(
        warn
          ? "equalizer.levels.repeat_differs"
          : "equalizer.levels.repeat_same",
        [decibel(check.repeat)],
      );
    } else if (other) {
      warn = true;
      text = $t("equalizer.levels.other_device");
    } else if (check) text = $t("equalizer.levels.room_done");
    return { player, check, why, text, warn };
  }),
);
/** Measuring the first room once more at the end tells whether the numbers can be trusted. */
const repeatTip = computed(() => {
  const done = rooms.value.filter((r) => r.check);
  if (done.length < 2 || done.some((r) => r.check?.repeat !== undefined))
    return "";
  const first = [...done].sort((a, b) =>
    a.check!.date.localeCompare(b.check!.date),
  )[0];
  return $t("equalizer.levels.repeat_tip", [first.player.name]);
});
</script>
