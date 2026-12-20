<template>
  <li class="flex flex-col gap-2 p-3">
    <div class="flex items-center gap-3">
      <span
        class="size-2.5 shrink-0 rounded-full"
        :class="dot"
        :aria-label="
          row.problems.length ? summary : $t('equalizer.house.check.ok')
        "
        role="img"
      />
      <div class="flex min-w-0 flex-1 flex-col">
        <span class="truncate font-semibold">{{ player.name }}</span>
        <span
          class="text-sm"
          :class="
            row.problems.length ? 'text-foreground' : 'text-muted-foreground'
          "
        >
          {{ summary }}
        </span>
      </div>
      <Button
        size="icon-sm"
        variant="ghost"
        :aria-expanded="open"
        :aria-label="
          open
            ? $t('equalizer.house.check.details_hide')
            : $t('equalizer.house.check.details_show')
        "
        @click="open = !open"
      >
        <ChevronDown
          class="size-4 transition-transform"
          :class="{ 'rotate-180': open }"
        />
      </Button>
    </div>
    <div
      v-if="fixes.length || canTest"
      class="flex flex-wrap items-center gap-2 pl-5.5"
    >
      <Button
        v-for="p in fixes"
        :key="p.kind"
        size="sm"
        :disabled="!!busy"
        @click="ask(p.fix!)"
      >
        <Spinner v-if="busy === p.fix" class="size-4" />
        {{ $t(`equalizer.house.check.fix.${p.fix}`) }}
      </Button>
      <Button
        v-if="canTest"
        size="sm"
        variant="outline"
        :disabled="!!busy"
        :title="$t('equalizer.house.check.test_hint')"
        @click="ask('test')"
      >
        <Spinner v-if="busy === 'test'" class="size-4" />
        <Volume2 v-else class="size-4" />
        {{
          busy === "test"
            ? $t("equalizer.house.check.test_playing")
            : $t("equalizer.house.check.test")
        }}
      </Button>
    </div>
    <div
      v-if="confirming"
      class="flex flex-col gap-2 rounded-md bg-amber-500/10 p-3 text-sm"
      role="alert"
    >
      <p class="m-0 flex gap-2">
        <TriangleAlert
          class="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400"
        />{{ confirmText }}
      </p>
      <div class="flex flex-wrap gap-2">
        <Button size="sm" variant="warning" @click="run(confirming)">
          {{
            confirming === "test"
              ? $t("equalizer.house.check.yes_test")
              : $t("equalizer.house.check.yes_ungroup")
          }}
        </Button>
        <Button size="sm" variant="ghost" @click="confirming = null">
          {{ $t("equalizer.house.check.cancel") }}
        </Button>
      </div>
    </div>

    <CheckFacts
      v-if="open"
      :row="row"
      :eq-text="eqText"
      :evening="evening"
      @refresh="$emit('refresh')"
    />
  </li>
</template>

<script setup lang="ts">
// One speaker in the speaker check: a dot, one line of what is wrong, the buttons that put it
// right, and the details folded away. Claude AI, 2026-12-20.
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { $t } from "@/plugins/i18n";
import { ChevronDown, TriangleAlert, Volume2 } from "@lucide/vue";
import { computed, ref } from "vue";
import { playingUser, someoneElse } from "../owner";
import { useNames } from "../who/useNames";
import { fixSpeaker, playTestSound } from "./actions";
import CheckFacts from "./CheckFacts.vue";
import { problemText } from "./problemText";
import { groupedWith, type FixAction } from "./problems";
import type { CheckRow } from "./useCheck";

type Action = FixAction | "test";

const props = defineProps<{
  row: CheckRow;
  eqText: string | null;
  evening: boolean | null;
}>();
const emit = defineEmits<{ refresh: [] }>();

const names = useNames();
const open = ref(false);
const busy = ref<Action | null>(null);
const confirming = ref<"test" | "ungroup" | null>(null);

const player = computed(() => props.row.player);
const fixes = computed(() => props.row.problems.filter((p) => p.fix));
const canTest = computed(
  () => player.value.available && player.value.enabled !== false,
);
const summary = computed(() =>
  props.row.problems.length
    ? props.row.problems.map((p) => problemText(p, player.value)).join(" · ")
    : $t("equalizer.house.check.ok"),
);
const DOT = {
  bad: "bg-destructive",
  look: "bg-amber-500",
  ok: "bg-green-500",
  disabled: "bg-muted-foreground/40",
} as const;
const dot = computed(() => {
  const first = props.row.problems[0]?.kind;
  if (first === "disabled") return DOT.disabled;
  if (first === "unavailable") return DOT.bad;
  return first ? DOT.look : DOT.ok;
});

/** whose music an action would cut into: the speaker's own, or the group it plays in */
const affected = (action: Action) =>
  action === "ungroup" ? groupedWith(player.value) : player.value.player_id;
const confirmText = computed(() => {
  if (!confirming.value) return "";
  const id = affected(confirming.value);
  const user = id ? playingUser(id) : null;
  const who =
    (user && names.nameOf(user)) || $t("equalizer.house.check.someone");
  return confirming.value === "test"
    ? $t("equalizer.house.check.confirm_test", [who])
    : $t("equalizer.house.check.confirm_ungroup", [who, player.value.name]);
});

function ask(action: Action) {
  const id = affected(action);
  if ((action === "test" || action === "ungroup") && id && someoneElse(id)) {
    confirming.value = action;
    return;
  }
  void run(action);
}

async function run(action: Action) {
  confirming.value = null;
  busy.value = action;
  const { player_id, name } = player.value;
  try {
    if (action === "test") await playTestSound(player_id, name);
    else await fixSpeaker(player_id, name, action);
  } finally {
    busy.value = null;
  }
  // whether the EQ plays changes with the group, and only a read shows it
  if (action === "ungroup") emit("refresh");
}
</script>
