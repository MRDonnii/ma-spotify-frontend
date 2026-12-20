<template>
  <form
    class="flex min-w-0 flex-col gap-4 rounded-md border border-primary/40 p-3"
    @submit.prevent="submit"
  >
    <label class="flex flex-col gap-1 text-sm">
      {{ $t("equalizer.house.wake.name") }}
      <Input
        v-model="draft.name"
        class="h-11 text-sm"
        :placeholder="$t('equalizer.house.wake.name_example')"
        maxlength="60"
      />
    </label>
    <label
      class="flex flex-col gap-1 text-sm [&>[data-slot=native-select-wrapper]]:w-full"
    >
      {{ $t("equalizer.house.wake.room") }}
      <NativeSelect v-model="draft.playerId" class="h-11 text-sm" required>
        <NativeSelectOption value="" disabled>{{
          $t("equalizer.house.wake.pick_room")
        }}</NativeSelectOption>
        <NativeSelectOption
          v-for="p in speakers"
          :key="p.player_id"
          :value="p.player_id"
          >{{ p.name }}</NativeSelectOption
        >
      </NativeSelect>
    </label>
    <div class="flex flex-col gap-2">
      <label class="flex max-w-40 flex-col gap-1 text-sm">
        {{ $t("equalizer.house.wake.time") }}
        <Input
          type="time"
          class="h-11 text-sm"
          :model-value="draft.time"
          required
          @change="setTime"
        />
      </label>
      <div
        role="group"
        :aria-label="$t('equalizer.house.wake.days')"
        class="grid grid-cols-7 gap-1"
      >
        <button
          v-for="d in WEEK"
          :key="d"
          type="button"
          class="min-h-11 rounded-md border text-xs font-medium outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
          :class="
            draft.days.includes(d)
              ? 'border-primary bg-primary/10 text-primary'
              : 'text-muted-foreground hover:bg-muted/50'
          "
          :aria-pressed="draft.days.includes(d)"
          :aria-label="dayName(d, 'long')"
          @click="toggleDay(d)"
        >
          {{ dayName(d, "short") }}
        </button>
      </div>
    </div>
    <div class="flex flex-col gap-1 text-sm">
      {{ $t("equalizer.house.wake.music") }}
      <WakePlaylistPicker v-model="media" />
    </div>
    <label class="flex min-h-11 items-center gap-3 text-sm">
      <span class="min-w-0 flex-1">{{
        $t("equalizer.house.wake.shuffle")
      }}</span>
      <Switch v-model="draft.shuffle" />
    </label>
    <div v-for="s in sliders" :key="s.key">
      <div class="mb-1 flex justify-between text-sm">
        <span>{{ $t(`equalizer.house.wake.${s.key}`) }}</span>
        <span class="tabular-nums text-muted-foreground">{{
          s.key === "fadeMinutes"
            ? $t("equalizer.house.wake.minutes", [draft[s.key]])
            : `${draft[s.key]}\u00a0%`
        }}</span>
      </div>
      <Slider
        class="min-h-11"
        :model-value="[draft[s.key]]"
        :min="s.min"
        :max="s.max"
        :step="1"
        :thumb-label="$t(`equalizer.house.wake.${s.key}`)"
        @update:model-value="(v) => v && setNumber(s.key, v[0])"
      />
    </div>
    <p
      v-if="room < VOLUME.max"
      class="m-0 flex gap-2 rounded-md bg-muted/50 p-3 text-sm"
    >
      <Info class="mt-0.5 size-4 shrink-0 text-muted-foreground" />
      {{
        $t("equalizer.house.wake.room_limit", [
          room,
          draft.targetVolume,
          onFullScale(draft.targetVolume, room),
        ])
      }}
    </p>
    <p v-if="missing" class="m-0 text-xs text-muted-foreground">
      {{ $t(`equalizer.house.wake.missing_${missing}`) }}
    </p>
    <div class="flex flex-wrap gap-2">
      <Button type="submit" class="min-h-11" :disabled="!!missing || saving">
        <Spinner v-if="saving" class="size-4" />
        {{ $t("equalizer.house.wake.save") }}
      </Button>
      <Button
        type="button"
        variant="ghost"
        class="min-h-11"
        @click="emit('cancel')"
      >
        {{ $t("equalizer.house.wake.cancel") }}
      </Button>
    </div>
  </form>
</template>

<script setup lang="ts">
// One wake-up being made or changed. Nothing is saved before "Save". Claude AI, 2026-12-20.
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import { Slider } from "@/components/ui/slider";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import type { Player } from "@/plugins/api/interfaces";
import { Info } from "@lucide/vue";
import { computed, reactive, ref, watch } from "vue";
import { roomLimit } from "../../evening/control";
import { isTime } from "../../evening/schedule";
import { dayName } from "./days";
import {
  FADE_MINUTES,
  onFullScale,
  VOLUME,
  volumes,
  WEEK,
  type Alarm,
  type AlarmDraft,
} from "./wake";
import WakePlaylistPicker from "./WakePlaylistPicker.vue";

const props = defineProps<{
  alarm: AlarmDraft;
  speakers: Player[];
  saving: boolean;
}>();
const emit = defineEmits<{ save: [alarm: Alarm]; cancel: [] }>();

const draft = reactive<AlarmDraft>({
  ...props.alarm,
  days: [...props.alarm.days],
});
const media = computed({
  get: () => draft.media,
  set: (v) => (draft.media = v),
});

type NumberKey = "startVolume" | "targetVolume" | "fadeMinutes";
const sliders: { key: NumberKey; min: number; max: number }[] = [
  { key: "startVolume", min: VOLUME.min, max: VOLUME.max - 1 },
  { key: "targetVolume", min: VOLUME.min + 1, max: VOLUME.max },
  { key: "fadeMinutes", min: FADE_MINUTES.min, max: FADE_MINUTES.max },
];
function setNumber(key: NumberKey, value: number) {
  draft[key] = value;
  if (key === "fadeMinutes") return;
  // the start stays below the target: the other one moves along
  const fixed =
    key === "startVolume"
      ? { ...volumes(value, Math.max(draft.targetVolume, value + 1)) }
      : volumes(Math.min(draft.startVolume, value - 1), value);
  Object.assign(draft, fixed);
}

function setTime(e: Event) {
  const input = e.target as HTMLInputElement;
  const value = input.value.slice(0, 5);
  if (isTime(value)) draft.time = value;
  else input.value = draft.time;
}
function toggleDay(day: number) {
  draft.days = draft.days.includes(day)
    ? draft.days.filter((d) => d !== day)
    : [...draft.days, day];
}

// the room's limit: the volumes count within it
const room = ref<number>(VOLUME.max);
watch(
  () => draft.playerId,
  async (id) => {
    room.value = VOLUME.max;
    if (!id) return;
    const limit = await roomLimit(id).catch(() => VOLUME.max);
    if (draft.playerId === id) room.value = limit;
  },
  { immediate: true },
);

const missing = computed(() => {
  if (!draft.playerId) return "room";
  if (!draft.media) return "music";
  if (!draft.days.length) return "days";
  return null;
});
function submit() {
  if (missing.value || !draft.media) return;
  emit("save", {
    ...draft,
    name: draft.name.trim(),
    days: [...draft.days],
    media: { ...draft.media },
  });
}
</script>
