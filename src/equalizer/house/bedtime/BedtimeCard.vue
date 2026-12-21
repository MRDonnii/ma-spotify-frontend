<template>
  <li class="flex min-w-0 flex-col gap-3 rounded-lg border bg-card p-4">
    <Button
      class="min-h-16 w-full text-lg font-bold"
      :disabled="disabled || busy"
      @click="emit('play')"
    >
      <Spinner v-if="busy" class="size-5" />
      <MoonStar v-else class="size-5" />
      <span class="truncate">{{
        $t("equalizer.house.bedtime.go", [setup.name])
      }}</span>
    </Button>
    <div class="flex flex-col gap-0.5 text-sm">
      <p v-if="tonightText" class="m-0 truncate">
        <span class="text-muted-foreground">{{
          setup.order !== "first"
            ? $t("equalizer.house.bedtime.tonight")
            : $t("equalizer.house.bedtime.plays")
        }}</span>
        {{ tonightText }}
      </p>
      <p class="m-0 truncate text-muted-foreground">
        {{ roomsText }}
        <template v-if="setup.volume !== null">
          ·
          {{
            $t("equalizer.house.bedtime.at_volume", [setup.volume])
          }}</template
        >
        <template v-if="setup.minutes">
          ·
          {{
            $t("equalizer.house.bedtime.timer_short", [setup.minutes])
          }}</template
        >
      </p>
      <p v-if="how.user" class="m-0 truncate text-muted-foreground">
        {{ $t("equalizer.house.bedtime.plays_as", [wantedName]) }}
      </p>
      <p v-if="how.blocked" class="m-0 text-amber-600 dark:text-amber-400">
        {{ $t("equalizer.house.bedtime.plays_as_blocked", [wantedName]) }}
      </p>
      <p
        v-for="c in cannotPlay"
        :key="c.uri"
        class="m-0 flex items-start gap-1.5 text-xs text-amber-600 dark:text-amber-400"
      >
        <TriangleAlert class="mt-px size-3.5 shrink-0" />
        {{
          $t("equalizer.house.bedtime.cannot_play_named", [
            c.name,
            playsAsName(setup),
          ])
        }}
      </p>
      <p
        v-if="sleep"
        class="m-0 flex items-center gap-1.5 font-semibold tabular-nums text-primary"
        aria-live="polite"
      >
        <Moon class="size-4" />
        {{ $t("equalizer.house.bedtime.stops_in", [sleep.text]) }}
      </p>
    </div>
    <div class="mt-auto flex flex-wrap gap-2">
      <DropdownMenu v-if="setup.choices.length > 1">
        <DropdownMenuTrigger as-child>
          <Button
            variant="secondary"
            class="min-h-11"
            :disabled="disabled || busy"
          >
            <ListMusic class="size-4" />{{
              $t("equalizer.house.bedtime.choose")
            }}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" class="eq-touch max-w-80">
          <DropdownMenuItem
            v-for="(c, i) in setup.choices"
            :key="c.uri"
            @click="emit('play', i)"
          >
            <span class="truncate">{{ c.name }}</span>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <Button
        v-if="sleep"
        variant="ghost"
        class="min-h-11"
        @click="stopSleep(sleep.owner)"
      >
        <X class="size-4" />{{ $t("equalizer.house.sleep.stop") }}
      </Button>
      <Button
        variant="ghost"
        size="icon"
        class="size-11"
        :aria-label="$t('equalizer.house.bedtime.edit', [setup.name])"
        @click="emit('edit')"
      >
        <Pencil class="size-4" />
      </Button>
      <Button
        variant="ghost"
        size="icon"
        class="size-11"
        :aria-label="$t('equalizer.house.bedtime.ha', [setup.name])"
        @click="emit('homeAssistant')"
      >
        <House class="size-4" />
      </Button>
      <Button
        variant="ghost"
        size="icon"
        class="size-11"
        :aria-label="$t('equalizer.house.bedtime.remove', [setup.name])"
        @click="emit('remove')"
      >
        <Trash2 class="size-4" />
      </Button>
    </div>
  </li>
</template>

<script setup lang="ts">
// One bedtime setup: the big button, another story, the countdown and the rest.
// Claude AI, 2026-12-20.
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Spinner } from "@/components/ui/spinner";
import {
  House,
  ListMusic,
  Moon,
  MoonStar,
  Pencil,
  Trash2,
  TriangleAlert,
  X,
} from "@lucide/vue";
import { $t } from "@/plugins/i18n";
import { computed } from "vue";
import { stopSleep } from "../sleep/run";
import type { SleepView } from "../sleep/useSleepClock";
import { tonightKnown, type Bedtime } from "./data";
import { useChoiceAccess } from "./useChoiceAccess";
import { playAsNow, usePlayAsUsers } from "./usePlayAs";

const props = defineProps<{
  setup: Bedtime;
  busy: boolean;
  disabled: boolean;
  sleep: SleepView | null;
  nameOf: (playerId: string) => string;
}>();
const emit = defineEmits<{
  play: [index?: number];
  edit: [];
  remove: [];
  homeAssistant: [];
}>();

/** tonight's choice, "something new" added when it starts with one, or that it is drawn */
const tonightText = computed(() => {
  const at = tonightKnown(props.setup, new Date());
  if (at === null) return $t("equalizer.house.bedtime.tonight_random");
  const c = props.setup.choices[at];
  if (!c) return "";
  return c.how === "new"
    ? $t("equalizer.house.bedtime.tonight_new", [c.name])
    : c.name;
});
const { blocked, playsAsName } = useChoiceAccess();
const cannotPlay = computed(() => blocked(props.setup));
const { nameOf: userName } = usePlayAsUsers();
const how = computed(() => playAsNow(props.setup));
const wantedName = computed(
  () =>
    userName(how.value.wanted) ?? $t("equalizer.house.bedtime.play_as_other"),
);
const roomsText = computed(() =>
  props.setup.rooms.map(props.nameOf).join(", "),
);
</script>
