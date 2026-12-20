<template>
  <li class="flex flex-col gap-1.5 px-3 py-3">
    <div class="flex min-w-0 items-center gap-3">
      <RouterLink
        :to="roomPage(row.player.player_id)"
        class="min-w-0 flex-1 truncate text-sm font-semibold text-foreground no-underline hover:underline"
        >{{ row.player.name }}</RouterLink
      >
      <span
        class="shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold tabular-nums"
        :class="
          row.state === 'on'
            ? 'bg-primary/15 text-primary'
            : 'bg-muted text-muted-foreground'
        "
        :aria-label="$t('equalizer.levels.turned_down', [pill])"
        >{{ pill }}</span
      >
      <Switch
        v-if="row.check"
        :model-value="!row.check.out"
        :disabled="disabled"
        :aria-label="$t('equalizer.levels.count_in', [row.player.name])"
        @update:model-value="emit('count', $event === true)"
      />
    </div>
    <!-- how much louder than the quietest room it plays by itself -->
    <div
      v-if="row.plan"
      class="h-1.5 overflow-hidden rounded-full bg-muted"
      aria-hidden="true"
    >
      <div
        class="h-full rounded-full bg-primary/60"
        :style="{ width: `${bar}%` }"
      ></div>
    </div>
    <p class="m-0 text-xs text-muted-foreground">{{ status }}</p>
    <p
      v-for="text in warnings"
      :key="text"
      class="m-0 flex gap-1.5 text-xs text-amber-600 dark:text-amber-400"
    >
      <TriangleAlert class="mt-px size-3.5 shrink-0" />{{ text }}
    </p>
    <Button
      v-if="row.state !== 'none' && (!row.check || row.state === 'changed')"
      class="self-start"
      variant="secondary"
      size="sm"
      :disabled="disabled"
      @click="emit('takeOff')"
    >
      {{
        row.state === "changed"
          ? $t("equalizer.levels.forget")
          : $t("equalizer.levels.take_off")
      }}
    </Button>
  </li>
</template>

<script setup lang="ts">
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { api } from "@/plugins/api";
import { $t } from "@/plugins/i18n";
import { TriangleAlert } from "@lucide/vue";
import { computed } from "vue";
import { roomPage } from "../speakers";
import { groupSkipsDsp } from "./blocked";
import { decibel, turned } from "./format";
import { BEHIND_DB, MAX_CUT_DB } from "./plan";
import type { LevelRow } from "./useLevelRows";
import { volumeBy } from "./volumeHold";

const props = defineProps<{
  row: LevelRow;
  /** what "adjust" would turn it down by, when that is something else */
  target?: number;
  disabled: boolean;
}>();
const emit = defineEmits<{ count: [on: boolean]; takeOff: [] }>();

/** Places or repeats further apart than this make the number uncertain, dB. */
const UNEVEN_DB = 3;
const QUIETEST_DB = 0.25;

const bar = computed(() =>
  Math.min(100, ((props.row.plan?.above ?? 0) / (MAX_CUT_DB * 1.5)) * 100),
);
const pill = computed(() =>
  props.target === undefined
    ? turned(props.row.now)
    : `${turned(props.row.now)} \u2192 ${turned(props.target)}`,
);
const status = computed(() => {
  const { row } = props;
  if (!row.check) return $t("equalizer.levels.not_checked");
  if (row.check.out) return $t("equalizer.levels.left_out");
  if (row.again) return $t("equalizer.levels.check_again");
  if (!row.plan) return $t("equalizer.levels.checked");
  if (row.plan.behind >= BEHIND_DB)
    return $t("equalizer.levels.behind", [decibel(row.plan.behind)]);
  return row.plan.above < QUIETEST_DB
    ? $t("equalizer.levels.quietest")
    : $t("equalizer.levels.louder", [decibel(row.plan.above)]);
});
const warnings = computed(() => {
  const { row } = props;
  const out: string[] = [];
  if (row.state === "changed") out.push($t("equalizer.levels.by_hand"));
  if (row.state === "dsp_off") out.push($t("equalizer.levels.dsp_off"));
  if (groupSkipsDsp(row.player, api.players))
    out.push($t("equalizer.levels.group_skips"));
  if (volumeBy(row.player) === "other")
    out.push($t("equalizer.levels.other_device"));
  if ((row.check?.spread ?? 0) > UNEVEN_DB)
    out.push($t("equalizer.levels.uneven", [decibel(row.check!.spread)]));
  if (Math.abs(row.check?.repeat ?? 0) > UNEVEN_DB)
    out.push($t("equalizer.levels.unsteady", [decibel(row.check!.repeat!)]));
  return out;
});
</script>
