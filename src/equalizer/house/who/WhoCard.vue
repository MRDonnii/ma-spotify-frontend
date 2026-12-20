<template>
  <li
    class="flex flex-col gap-3 rounded-lg border bg-card p-4 max-[600px]:p-3"
    :class="{
      'opacity-60': room.state === 'unavailable',
      'border-amber-500/60': other,
    }"
  >
    <div class="flex items-start gap-3">
      <div
        class="flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-md bg-muted"
      >
        <img
          v-if="media?.image"
          :src="media.image"
          alt=""
          class="size-full object-cover"
          loading="lazy"
        />
        <Music v-else class="size-6 text-muted-foreground" />
      </div>
      <div class="flex min-w-0 flex-1 flex-col gap-0.5">
        <h3 class="m-0 truncate text-base font-bold">{{ room.player.name }}</h3>
        <p class="m-0 flex items-center gap-1.5 text-xs text-muted-foreground">
          <span class="size-2 shrink-0 rounded-full" :class="dot" />
          {{ $t(`equalizer.house.who.state.${room.state}`) }}
          <template v-if="volumeText"> · {{ volumeText }}</template>
        </p>
        <template v-if="media && room.state !== 'unavailable'">
          <p class="m-0 truncate text-sm font-medium">{{ media.title }}</p>
          <p
            v-if="media.artist"
            class="m-0 truncate text-sm text-muted-foreground"
          >
            {{ media.artist }}
          </p>
        </template>
        <p v-else class="m-0 text-sm text-muted-foreground">
          {{ $t("equalizer.house.who.nothing") }}
        </p>
      </div>
    </div>

    <p
      v-if="other"
      class="m-0 flex gap-2 rounded-md bg-amber-500/10 px-3 py-2 text-sm"
    >
      <UserRound
        class="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400"
      />{{ otherText }}
    </p>
    <p v-else-if="media" class="m-0 flex items-center gap-2 text-sm">
      <UserRound class="size-4 shrink-0 text-muted-foreground" />
      {{ $t("equalizer.house.who.started_by", [starter]) }}
    </p>
    <p v-if="room.members.length" class="m-0 flex items-center gap-2 text-sm">
      <Link2 class="size-4 shrink-0 text-muted-foreground" />
      {{ $t("equalizer.house.who.together", [memberNames]) }}
    </p>

    <div class="mt-auto flex flex-wrap gap-2">
      <Button
        v-if="room.state !== 'unavailable'"
        size="sm"
        :variant="selected ? 'secondary' : 'outline'"
        :disabled="selected"
        @click="$emit('select')"
      >
        <Check v-if="selected" class="size-4" />
        <SlidersHorizontal v-else class="size-4" />
        {{
          selected
            ? $t("equalizer.house.who.selected")
            : $t("equalizer.house.who.select")
        }}
      </Button>
      <SleepMoon
        v-if="room.state === 'playing' || room.state === 'paused'"
        :player-id="room.player.player_id"
        :name="room.player.name"
      />
      <Button v-if="speaker" size="sm" variant="ghost" as-child>
        <RouterLink :to="roomPage(room.player.player_id)">
          <DoorOpen class="size-4" />
          {{ $t("equalizer.house.who.room_page") }}
        </RouterLink>
      </Button>
    </div>
  </li>
</template>

<script setup lang="ts">
// One room of "who plays where". Claude AI, 2026-12-20.
import { Button } from "@/components/ui/button";
import { isSpeakerPlayer } from "@/helpers/players";
import { $t } from "@/plugins/i18n";
import {
  Check,
  DoorOpen,
  Link2,
  Music,
  SlidersHorizontal,
  UserRound,
} from "@lucide/vue";
import { computed } from "vue";
import { roomPage } from "../../speakers";
import SleepMoon from "../sleep/SleepMoon.vue";
import { nowPlaying, startedBy } from "./nowPlaying";
import type { WhoRoom } from "./rooms";
import { useNames } from "./useNames";

const props = defineProps<{
  room: WhoRoom;
  /** someone else plays here right now */
  other: boolean;
  selected: boolean;
}>();
defineEmits<{ select: [] }>();

const names = useNames();
const media = computed(() => nowPlaying(props.room.player));
const starter = computed(() => names.label(startedBy(props.room.player)));
const otherText = computed(() => {
  const id = startedBy(props.room.player);
  const name = id ? names.nameOf(id) : null;
  return name
    ? $t("equalizer.house.who.someone_else", [name])
    : $t("equalizer.house.who.someone_else_unknown");
});
const memberNames = computed(() =>
  props.room.members.map((m) => m.name).join(", "),
);
const speaker = computed(() => isSpeakerPlayer(props.room.player));
const volumeText = computed(() => {
  const p = props.room.player;
  if (props.room.state === "unavailable") return "";
  if (p.volume_muted) return $t("equalizer.house.who.muted");
  return typeof p.volume_level === "number"
    ? $t("equalizer.house.who.volume", [Math.round(p.volume_level)])
    : "";
});
const DOTS = {
  playing: "bg-green-500",
  paused: "bg-amber-500",
  idle: "bg-muted-foreground/50",
  off: "bg-muted-foreground/30",
  unavailable: "bg-destructive",
} as const;
const dot = computed(() => DOTS[props.room.state]);
</script>
