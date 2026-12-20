<template>
  <fieldset class="m-0 flex min-w-0 flex-col gap-2 border-0 p-0">
    <legend class="mb-1 text-sm font-medium">
      {{ $t("equalizer.house.bedtime.play_as") }}
    </legend>
    <NativeSelect
      :model-value="playAs ?? ''"
      class="h-11 w-full"
      :aria-label="$t('equalizer.house.bedtime.play_as')"
      @update:model-value="emit('update:playAs', String($event ?? '') || null)"
    >
      <NativeSelectOption value="">
        {{ $t("equalizer.house.bedtime.play_as_auto") }}
      </NativeSelectOption>
      <NativeSelectOption
        v-for="u in users"
        :key="u.user_id"
        :value="u.user_id"
      >
        {{ label(u) }}
      </NativeSelectOption>
    </NativeSelect>
    <p v-if="!blocked" class="m-0 text-xs text-muted-foreground">
      {{ explain }}
    </p>
    <p v-if="blocked" class="m-0 text-xs text-amber-600 dark:text-amber-400">
      {{ $t("equalizer.house.bedtime.play_as_blocked") }}
    </p>
    <p
      v-if="notAllowed.length"
      class="m-0 text-xs text-amber-600 dark:text-amber-400"
    >
      {{
        $t("equalizer.house.bedtime.play_as_room_missing", [
          wantedName,
          notAllowed.map(nameOf).join(", "),
        ])
      }}
    </p>
    <label
      v-if="playAs && rooms.length"
      class="flex items-center justify-between gap-3 text-sm"
    >
      <span>{{
        $t("equalizer.house.bedtime.play_as_remember", [
          wantedName,
          nameOf(rooms[0]),
        ])
      }}</span>
      <Switch
        :model-value="remember"
        @update:model-value="(v) => emit('update:remember', v)"
      />
    </label>
    <label class="flex items-center justify-between gap-3 text-sm">
      <span>
        <span class="block font-medium">{{
          $t("equalizer.house.bedtime.age")
        }}</span>
        <span class="block text-xs text-muted-foreground">{{
          $t("equalizer.house.bedtime.age_help")
        }}</span>
      </span>
      <Input
        :model-value="age"
        type="number"
        inputmode="numeric"
        :min="AGE_RANGE.min"
        :max="AGE_RANGE.max"
        class="h-11 w-20 shrink-0"
        @update:model-value="setAge"
      />
    </label>
  </fieldset>
</template>

<script setup lang="ts">
// "Play as" in the bedtime editor: the Music Assistant user the setup plays as (their own music
// account streams), whether that is the room's person, and the child's age for the story
// suggestions. Claude AI, 2026-12-21.
import { Input } from "@/components/ui/input";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import { Switch } from "@/components/ui/switch";
import type { UserSummary } from "@/plugins/api/interfaces";
import { $t } from "@/plugins/i18n";
import { store } from "@/plugins/store";
import { computed } from "vue";
import { AGE_RANGE, DEFAULT_AGE } from "./data";
import { playAs as howItPlays, roomsNotAllowed, wantedUser } from "./playas";
import { canPlayAsOthers, usePlayAsUsers } from "./usePlayAs";

const props = defineProps<{
  playAs: string | null;
  age: number;
  remember: boolean;
  rooms: string[];
  people: Record<string, string>;
  nameOf: (playerId: string) => string;
}>();
const emit = defineEmits<{
  "update:playAs": [user: string | null];
  "update:age": [age: number];
  "update:remember": [remember: boolean];
}>();

const { users, nameOf: userName, userOf } = usePlayAsUsers();
const self = computed(() => store.currentUser?.user_id ?? null);
const label = (u: UserSummary) => {
  const name = u.display_name || u.username;
  return u.user_id === self.value
    ? $t("equalizer.house.bedtime.play_as_me", [name])
    : name;
};

const wanted = computed(() =>
  wantedUser({ playAs: props.playAs, rooms: props.rooms }, props.people),
);
const wantedName = computed(
  () => userName(wanted.value) ?? $t("equalizer.house.bedtime.play_as_other"),
);
const blocked = computed(
  () => howItPlays(wanted.value, self.value, canPlayAsOthers()).blocked,
);
const notAllowed = computed(() =>
  wanted.value ? roomsNotAllowed(userOf(wanted.value), props.rooms) : [],
);
const roomWithPerson = computed(() => props.rooms.find((r) => props.people[r]));
const explain = computed(() => {
  if (!wanted.value) return $t("equalizer.house.bedtime.play_as_starter");
  if (!props.playAs && roomWithPerson.value)
    return $t("equalizer.house.bedtime.play_as_room", [
      wantedName.value,
      props.nameOf(roomWithPerson.value),
    ]);
  return $t("equalizer.house.bedtime.play_as_help", [wantedName.value]);
});

function setAge(value: string | number) {
  const n = Math.round(Number(value));
  emit(
    "update:age",
    Number.isFinite(n) && n > 0
      ? Math.min(AGE_RANGE.max, Math.max(AGE_RANGE.min, n))
      : DEFAULT_AGE,
  );
}
</script>
