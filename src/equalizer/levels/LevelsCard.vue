<template>
  <section
    class="flex flex-col gap-4 rounded-lg border bg-card p-4 max-[600px]:p-3"
  >
    <div>
      <h2 class="m-0 flex items-center gap-2 text-lg font-bold">
        <Scale class="size-5 shrink-0 text-primary" />
        {{ $t("equalizer.levels.title") }}
      </h2>
      <p class="m-0 mt-0.5 text-sm text-muted-foreground">
        {{ $t("equalizer.levels.intro") }}
      </p>
    </div>

    <template v-if="level.shown.value.length">
      <p
        v-for="text in notes"
        :key="text"
        class="m-0 flex gap-2 rounded-md bg-amber-500/10 p-3 text-sm"
      >
        <TriangleAlert
          class="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400"
        />{{ text }}
      </p>
      <ul
        class="m-0 flex list-none flex-col divide-y divide-border rounded-md border p-0"
      >
        <LevelRoomRow
          v-for="row in level.shown.value"
          :key="row.player.player_id"
          :row="row"
          :target="level.wanted.value[row.player.player_id]"
          :disabled="!canWrite || level.busy.value"
          @count="(on) => level.count(row.player.player_id, on)"
          @take-off="level.takeOff([row.player.player_id])"
        />
      </ul>
      <p class="m-0 text-xs text-muted-foreground">
        {{ summary }}
      </p>
    </template>

    <div class="flex flex-wrap items-center gap-2">
      <Button
        v-if="todo"
        class="max-sm:w-full"
        :disabled="!canWrite || level.busy.value || level.loading.value"
        @click="level.apply()"
      >
        <Spinner v-if="level.busy.value" class="size-4" />
        <Check v-else class="size-4" />
        {{
          level.drifted.value
            ? $t("equalizer.levels.adjust_again")
            : $t("equalizer.levels.adjust")
        }}
      </Button>
      <Button
        class="max-sm:w-full"
        :variant="todo ? 'secondary' : 'default'"
        :disabled="!canWrite || level.busy.value"
        @click="open = true"
      >
        <AudioLines class="size-4" />
        {{
          level.checked.value.length
            ? $t("equalizer.levels.more_rooms")
            : $t("equalizer.levels.start")
        }}
      </Button>
      <Button
        v-if="level.adjusted.value.length"
        class="max-sm:w-full"
        variant="ghost"
        :disabled="!canWrite || level.busy.value"
        @click="
          level.takeOff(level.adjusted.value.map((r) => r.player.player_id))
        "
      >
        <Undo2 class="size-4" />
        {{ $t("equalizer.levels.take_off_all") }}
      </Button>
    </div>
    <p v-if="!canWrite" class="m-0 text-sm text-muted-foreground">
      {{ $t("equalizer.no_permission") }}
    </p>
    <p v-else-if="todo" class="m-0 text-xs text-muted-foreground">
      {{ $t("equalizer.levels.adjust_help") }}
    </p>

    <Collapsible v-model:open="limits" class="rounded-md border">
      <CollapsibleTrigger
        class="flex min-h-11 w-full items-center gap-2 px-3 py-2 text-left text-sm"
      >
        <CircleHelp class="size-4 shrink-0 text-muted-foreground" />
        <span class="flex-1">{{ $t("equalizer.levels.limits") }}</span>
        <ChevronDown
          class="size-4 shrink-0 transition-transform"
          :class="{ 'rotate-180': limits }"
        />
      </CollapsibleTrigger>
      <CollapsibleContent>
        <ul class="m-0 flex list-disc flex-col gap-1.5 pb-3 pl-8 pr-3 text-sm">
          <li v-for="key in LIMITS" :key="key">
            {{ $t(`equalizer.levels.limit.${key}`) }}
          </li>
        </ul>
      </CollapsibleContent>
    </Collapsible>

    <LevelCheckDialog v-model:open="open" @checked="level.refresh()" />
  </section>
</template>

<script setup lang="ts">
// "Same loudness in all rooms" on the Equalizer's general page. Claude AI, 2026-12-20.
import { Button } from "@/components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Spinner } from "@/components/ui/spinner";
import { api } from "@/plugins/api";
import { Scope } from "@/plugins/api/interfaces";
import { authManager } from "@/plugins/auth";
import { $t } from "@/plugins/i18n";
import {
  AudioLines,
  Check,
  ChevronDown,
  CircleHelp,
  Scale,
  TriangleAlert,
  Undo2,
} from "@lucide/vue";
import { computed, onMounted, ref } from "vue";
import { decibel } from "./format";
import LevelCheckDialog from "./LevelCheckDialog.vue";
import LevelRoomRow from "./LevelRoomRow.vue";
import { MAX_CUT_DB } from "./plan";
import { useLevelRows } from "./useLevelRows";
import { restorePendingVolume } from "./volumeHold";

const LIMITS = [
  "group",
  "amplifier",
  "slider",
  "other_volume",
  "bass",
  "places",
];

const level = useLevelRows();
const open = ref(false);
const limits = ref(false);
const canWrite = computed(() =>
  authManager.hasScope(Scope.CONFIG_PLAYERS_WRITE),
);
const todo = computed(() => Object.keys(level.wanted.value).length > 0);
const summary = computed(() => {
  const round = level.state.value.round;
  if (!round) return "";
  return $t("equalizer.levels.round", [
    round.device || $t("equalizer.measure.computer"),
    round.volume,
  ]);
});
const nameOf = (id: string) => api.players[id]?.name ?? id;
const notes = computed(() => {
  const plan = level.plan.value;
  const out: string[] = [];
  if (level.checked.value.length && !plan)
    out.push($t("equalizer.levels.one_room"));
  if (plan?.weak.length) {
    const ids = Object.keys(plan.rooms);
    const strong = ids.filter((id) => !plan.weak.includes(id));
    // the odd one out is named: one weak speaker, or one that is far too loud
    const loud = strong.length < plan.weak.length;
    out.push(
      $t(`equalizer.levels.${loud ? "strong" : "weak"}`, [
        (loud ? strong : plan.weak).map(nameOf).join(", "),
        decibel(MAX_CUT_DB),
        decibel(Math.max(...plan.weak.map((id) => plan.rooms[id].behind))),
        decibel(plan.withoutWeak),
      ]),
    );
  }
  if (level.drifted.value) out.push($t("equalizer.levels.drifted"));
  return out;
});
// a check that never finished left a speaker at the volume of the check
onMounted(() => void restorePendingVolume());
</script>
