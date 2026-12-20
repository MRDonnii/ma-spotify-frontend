<template>
  <div class="flex flex-col gap-3 rounded-md bg-muted/40 p-3 text-sm">
    <dl
      class="m-0 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 @[700px]:grid-cols-[auto_1fr_auto_1fr]"
    >
      <template v-for="f in facts" :key="f.label">
        <dt class="text-muted-foreground">{{ f.label }}</dt>
        <dd class="m-0 min-w-0 break-words">{{ f.value }}</dd>
      </template>
    </dl>
    <p
      v-if="groupProblem?.note"
      class="m-0 flex gap-2 rounded-md bg-amber-500/10 p-2"
    >
      <TriangleAlert
        class="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400"
      />{{ $t(`equalizer.group.${groupProblem.note}`) }}
    </p>
    <p v-if="hasLimit" class="m-0 text-xs text-muted-foreground">
      {{ $t("equalizer.house.check.rule") }}
    </p>
    <div class="flex flex-wrap gap-2">
      <Button
        size="sm"
        variant="outline"
        :disabled="row.details?.loading"
        @click="$emit('refresh')"
      >
        <RefreshCw
          class="size-4"
          :class="{ 'animate-spin': row.details?.loading }"
        />
        {{ $t("equalizer.house.check.refresh") }}
      </Button>
      <Button v-if="hasLimit" size="sm" variant="ghost" as-child>
        <RouterLink :to="{ name: 'house', params: { section: 'limits' } }">
          <Gauge class="size-4" />
          {{ $t("equalizer.house.check.change_limit") }}
        </RouterLink>
      </Button>
    </div>
  </div>
</template>

<script setup lang="ts">
// The details of one speaker in the speaker check. Claude AI, 2026-12-20.
import { Button } from "@/components/ui/button";
import { PLAYER_CONTROL_NONE } from "@/plugins/api/interfaces";
import { $t } from "@/plugins/i18n";
import { Gauge, RefreshCw, TriangleAlert } from "@lucide/vue";
import { computed } from "vue";
import { roomState } from "../who/rooms";
import { agoText, groupedWith, lastSeen } from "./problems";
import { playerNames } from "./problemText";
import type { CheckRow } from "./useCheck";

const props = defineProps<{
  row: CheckRow;
  eqText: string | null;
  evening: boolean | null;
}>();
defineEmits<{ refresh: [] }>();

const t = (key: string, args: unknown[] = []) =>
  $t(`equalizer.house.check.${key}`, args);
const yesNo = (v: boolean | null | undefined) => (v ? t("yes") : t("no"));
const onOff = (v: boolean | null | undefined) => (v ? t("on") : t("off"));

const groupProblem = computed(() =>
  props.row.problems.find((p) => p.kind === "dsp_group"),
);
const hasLimit = computed(
  () => props.row.player.volume_control !== PLAYER_CONTROL_NONE,
);

/** a fact that needs the DSP read first */
function read<T>(
  value: T | null | undefined,
  show: (v: NonNullable<T>) => string,
): string {
  const d = props.row.details;
  if (!d) return props.row.player.enabled === false ? "–" : t("reading");
  if (d.loading) return t("reading");
  return value === undefined || value === null
    ? t("unreadable")
    : show(value as NonNullable<T>);
}

const facts = computed(() => {
  const p = props.row.player;
  const d = props.row.details;
  const seen = lastSeen(p);
  const others = (p.group_members ?? []).filter((id) => id !== p.player_id);
  const leader = groupedWith(p);
  const list = [
    {
      label: t("fact.available"),
      value:
        p.available || !seen
          ? yesNo(p.available)
          : `${t("no")} · ${t("last_seen", [agoText(seen)])}`,
    },
    { label: t("fact.powered"), value: yesNo(p.powered !== false) },
    {
      label: t("fact.playing"),
      value: $t(`equalizer.house.who.state.${roomState(p)}`),
    },
    {
      label: t("fact.volume"),
      value:
        typeof p.volume_level === "number"
          ? t("percent", [Math.round(p.volume_level)])
          : "–",
    },
    { label: t("fact.muted"), value: yesNo(p.volume_muted) },
    {
      label: t("fact.group"),
      value: leader
        ? t("with", [playerNames([leader])])
        : others.length
          ? t("leads", [playerNames(others)])
          : t("alone"),
    },
    {
      label: t("fact.dsp"),
      value: read(d?.dsp, (c) => onOff(c.enabled)),
    },
    {
      label: t("fact.evening"),
      value: read(props.evening, onOff),
    },
    { label: t("fact.eq"), value: read(props.eqText, (s) => s) },
  ];
  if (hasLimit.value)
    list.push({
      label: t("fact.limit"),
      value: read(d?.limit, (v) =>
        v >= 100 ? t("no_limit") : t("percent", [v]),
      ),
    });
  return list;
});
</script>
