<template>
  <div class="flex flex-col gap-3">
    <p class="m-0 text-sm text-muted-foreground">
      {{ $t("equalizer.evening.plan_help") }}
    </p>
    <ul class="m-0 grid list-none gap-3 p-0 @3xl:grid-cols-2">
      <li
        v-for="plan in plans"
        :key="plan.id"
        class="flex min-w-0 flex-col gap-3 rounded-md border p-3"
      >
        <div
          class="flex items-center gap-3 [&>[data-slot=native-select-wrapper]]:min-w-0 [&>[data-slot=native-select-wrapper]]:flex-1"
        >
          <NativeSelect
            :model-value="plan.player ?? ''"
            class="h-11 min-w-0 flex-1 text-sm"
            :aria-label="$t('equalizer.evening.applies_to')"
            @update:model-value="
              (v: unknown) => edit(plan, { player: v ? String(v) : null })
            "
          >
            <NativeSelectOption
              v-for="o in options(plan)"
              :key="o.value"
              :value="o.value"
              >{{ o.label }}</NativeSelectOption
            >
          </NativeSelect>
          <Switch
            :model-value="plan.on"
            :aria-label="$t('equalizer.evening.plan_on')"
            @update:model-value="(v) => edit(plan, { on: v })"
          />
        </div>
        <div class="flex flex-wrap items-end gap-3">
          <label
            v-for="key in ['from', 'to'] as const"
            :key="key"
            class="flex min-w-28 flex-1 flex-col gap-1 text-sm"
          >
            {{ $t(`equalizer.evening.${key}`) }}
            <Input
              type="time"
              class="h-11 text-sm"
              :model-value="plan[key]"
              required
              @change="setTime(plan, key, $event)"
            />
          </label>
        </div>
        <div
          role="group"
          :aria-label="$t('equalizer.evening.days')"
          class="grid grid-cols-7 gap-1"
        >
          <button
            v-for="d in EVERY_DAY"
            :key="d"
            type="button"
            class="min-h-11 rounded-md border text-xs font-medium outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
            :class="
              plan.days.includes(d)
                ? 'border-primary bg-primary/10 text-primary'
                : 'text-muted-foreground hover:bg-muted/50'
            "
            :aria-pressed="plan.days.includes(d)"
            :aria-label="dayName(d, 'long')"
            @click="toggleDay(plan, d)"
          >
            {{ dayName(d, "short") }}
          </button>
        </div>
        <label
          class="flex flex-col gap-1 text-sm [&>[data-slot=native-select-wrapper]]:w-full"
        >
          {{ $t("equalizer.evening.while_playing") }}
          <NativeSelect
            :model-value="plan.playing"
            class="h-11 text-sm"
            @update:model-value="
              (v: unknown) =>
                edit(plan, { playing: v === 'wait' ? 'wait' : 'switch' })
            "
          >
            <NativeSelectOption value="switch">{{
              $t("equalizer.evening.playing_switch")
            }}</NativeSelectOption>
            <NativeSelectOption value="wait">{{
              $t("equalizer.evening.playing_wait")
            }}</NativeSelectOption>
          </NativeSelect>
        </label>
        <div class="flex items-center gap-2">
          <p class="m-0 min-w-0 flex-1 text-xs text-muted-foreground">
            {{ summary(plan) }}
          </p>
          <Button
            variant="ghost"
            class="size-11 shrink-0"
            :aria-label="$t('equalizer.evening.remove_plan')"
            @click="remove(plan)"
          >
            <Trash2 class="size-4" />
          </Button>
        </div>
      </li>
    </ul>
    <Button
      v-if="free.length"
      variant="secondary"
      class="min-h-11 self-start"
      @click="add"
    >
      <Plus class="size-4" />
      {{ $t("equalizer.evening.add_plan") }}
    </Button>
    <p v-if="plans.length > 1" class="m-0 text-xs text-muted-foreground">
      {{ $t("equalizer.evening.own_first") }}
    </p>
  </div>
</template>

<script setup lang="ts">
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import { Switch } from "@/components/ui/switch";
import type { Player } from "@/plugins/api/interfaces";
import { $t, i18n } from "@/plugins/i18n";
import { Plus, Trash2 } from "@lucide/vue";
import { useIntervalFn } from "@vueuse/core";
import { computed, ref } from "vue";
import { newId } from "../rooms/roomData";
import {
  EVERY_DAY,
  isComplete,
  isTime,
  lastChange,
  localZone,
  nextChange,
  planFor,
  type Plan,
} from "./schedule";
import type { EveningState } from "./state";
import { eveningState as state, updateEvening } from "./store";

const props = defineProps<{ speakers: Player[] }>();
const MINUTE_MS = 60_000;
const now = ref(new Date());
useIntervalFn(() => (now.value = new Date()), MINUTE_MS / 4);
const plans = computed(() => state.value.plans);
const locale = () => String(i18n.global.locale.value).replace("_", "-");

// ---------- for whom ----------
const targets = computed(() => [
  { value: "", label: $t("equalizer.evening.all_speakers") },
  ...props.speakers.map((p) => ({ value: p.player_id, label: p.name })),
]);
const free = computed(() =>
  targets.value.filter(
    (t) => !plans.value.some((p) => (p.player ?? "") === t.value),
  ),
);
/** its own and those without a plan; a speaker that is not here keeps its line */
const options = (plan: Plan) => {
  const own = plan.player ?? "";
  const known = targets.value.filter(
    (t) => t.value === own || free.value.includes(t),
  );
  return known.some((t) => t.value === own)
    ? known
    : [{ value: own, label: $t("equalizer.backup.unknown") }, ...known];
};

// ---------- changes ----------
/** A changed plan takes over from now: evening mode goes on at once when it is evening, but
 *  one that is not switches nothing off that was switched on by hand. Speakers the change
 *  does not reach are left alone. */
function settled(before: EveningState, plans: Plan[]): EveningState {
  const at = Date.now();
  const done = { ...before.done };
  for (const { player_id: id } of props.speakers) {
    const plan = planFor(plans, id);
    if (JSON.stringify(plan) === JSON.stringify(planFor(before.plans, id)))
      continue;
    if (plan && lastChange(plan, at)?.evening) delete done[id];
    else done[id] = at;
  }
  return { ...before, plans, done };
}
const change = (edited: (plans: Plan[]) => Plan[]) =>
  updateEvening((s) => settled(s, edited(s.plans)));
const edit = (plan: Plan, part: Partial<Plan>) =>
  void change((list) =>
    list.map((p) =>
      p.id === plan.id ? { ...p, ...part, zone: localZone() } : p,
    ),
  );
const remove = (plan: Plan) =>
  void change((list) => list.filter((p) => p.id !== plan.id));
const add = () =>
  void change((list) => [
    ...list,
    {
      id: newId(),
      player: free.value[0].value || null,
      on: true,
      from: "22:00",
      to: "07:00",
      days: [...EVERY_DAY],
      playing: "switch",
      zone: localZone(),
    },
  ]);
function setTime(plan: Plan, key: "from" | "to", e: Event) {
  const input = e.target as HTMLInputElement;
  const value = input.value.slice(0, 5);
  if (isTime(value)) edit(plan, { [key]: value });
  else input.value = plan[key];
}
const toggleDay = (plan: Plan, day: number) =>
  edit(plan, {
    days: plan.days.includes(day)
      ? plan.days.filter((d) => d !== day)
      : [...plan.days, day],
  });

// ---------- in words ----------
/** 4 January 1970 was a Sunday. */
const dayName = (day: number, weekday: "short" | "long") =>
  new Date(Date.UTC(1970, 0, 4 + day)).toLocaleDateString(locale(), {
    weekday,
    timeZone: "UTC",
  });
function summary(plan: Plan) {
  if (!plan.on) return $t("equalizer.evening.plan_off");
  if (!plan.days.length) return $t("equalizer.evening.no_days");
  if (!isComplete(plan)) return $t("equalizer.evening.same_times");
  const next = nextChange(plan, now.value.getTime());
  if (!next) return "";
  const when = new Date(next.at).toLocaleString(locale(), {
    weekday: "long",
    hour: "2-digit",
    minute: "2-digit",
  });
  return $t(`equalizer.evening.${next.evening ? "next_on" : "next_off"}`, [
    when,
  ]);
}
</script>
