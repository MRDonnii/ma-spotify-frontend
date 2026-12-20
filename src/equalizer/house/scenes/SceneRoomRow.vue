<template>
  <li class="flex min-w-0 flex-col gap-2 rounded-md border p-3">
    <div class="flex items-center gap-2">
      <span class="min-w-0 flex-1">
        <span class="block truncate font-medium">{{ name }}</span>
        <span v-if="leads" class="block text-xs text-muted-foreground">
          {{ $t("equalizer.house.scenes.leads") }}
        </span>
      </span>
      <Button
        v-if="!first"
        variant="ghost"
        class="size-11"
        :aria-label="$t('equalizer.house.scenes.move_up', [name])"
        @click="emit('up')"
      >
        <ArrowUp class="size-4" />
      </Button>
      <Button
        variant="ghost"
        class="size-11"
        :aria-label="$t('equalizer.house.scenes.remove_room', [name])"
        @click="emit('remove')"
      >
        <X class="size-4" />
      </Button>
    </div>
    <label class="flex items-center justify-between gap-3 text-sm">
      {{ $t("equalizer.house.scenes.set_volume") }}
      <Switch
        :model-value="room.volume !== null"
        @update:model-value="
          (on) => patch({ volume: on ? DEFAULT_VOLUME : null })
        "
      />
    </label>
    <div v-if="room.volume !== null" class="flex items-center gap-3">
      <Volume2 class="size-4 shrink-0 text-muted-foreground" />
      <Slider
        class="flex-1"
        :model-value="[room.volume]"
        :min="VOLUME_RANGE.min"
        :max="VOLUME_RANGE.max"
        :step="1"
        :thumb-label="$t('equalizer.house.scenes.volume_of', [name])"
        @update:model-value="(v) => v && patch({ volume: v[0] })"
      />
      <span class="w-12 text-right text-sm tabular-nums">
        {{ room.volume }} %
      </span>
    </div>
    <p
      v-if="limit !== null && room.volume !== null"
      class="m-0 text-xs text-muted-foreground"
    >
      {{ $t("equalizer.house.scenes.limit", [limit]) }}
    </p>
    <label
      v-if="canChangeSound && versions.length"
      class="flex flex-col gap-1 text-sm"
    >
      {{ $t("equalizer.house.scenes.sound") }}
      <NativeSelect
        :model-value="room.version ?? ''"
        class="h-11 w-full"
        @update:model-value="patch({ version: String($event ?? '') || null })"
      >
        <NativeSelectOption value="">
          {{ $t("equalizer.house.scenes.sound_keep") }}
        </NativeSelectOption>
        <NativeSelectOption v-for="v in versions" :key="v.id" :value="v.id">
          {{ versionName(v) }}
        </NativeSelectOption>
      </NativeSelect>
    </label>
  </li>
</template>

<script setup lang="ts">
// One room of a scene in the editor: its volume, with the room's limit next to it, and its sound.
// Claude AI, 2026-12-20.
import { Button } from "@/components/ui/button";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { api } from "@/plugins/api";
import { $t } from "@/plugins/i18n";
import { ArrowUp, Volume2, X } from "@lucide/vue";
import { computed, onMounted, ref } from "vue";
import { eveningState } from "../../evening/store";
import { useRooms } from "../../rooms/useRooms";
import { VOLUME_RANGE, type SceneRoom } from "./data";
import { versionName } from "./presets";
import { roomLimit } from "./run";

const DEFAULT_VOLUME = 25;
const props = defineProps<{
  room: SceneRoom;
  name: string;
  first: boolean;
  /** leads the others when the scene plays together */
  leads: boolean;
  canChangeSound: boolean;
}>();
const emit = defineEmits<{
  update: [room: SceneRoom];
  remove: [];
  up: [];
}>();
const patch = (part: Partial<SceneRoom>) =>
  emit("update", { ...props.room, ...part });

const { room: roomOf } = useRooms();
const versions = computed(() =>
  roomOf(props.room.playerId).versions.filter((v) => !v.archived),
);

/** the room's limit; null when this user may not read it */
const limit = ref<number | null>(null);
onMounted(async () => {
  try {
    const value = await api.getPlayerConfigValue(
      props.room.playerId,
      "max_volume",
    );
    const max = typeof value === "number" ? value : Number(value);
    limit.value = roomLimit(
      Number.isFinite(max) ? max : null,
      eveningState.value.limits[props.room.playerId],
    );
  } catch {
    limit.value = null;
  }
});
</script>
