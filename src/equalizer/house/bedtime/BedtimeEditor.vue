<template>
  <Dialog :open="open" @update:open="emit('update:open', $event)">
    <DialogContent
      class="eq-touch flex max-h-[92dvh] flex-col gap-4 overflow-y-auto sm:max-w-[640px]"
    >
      <DialogHeader>
        <DialogTitle>{{
          isNew
            ? $t("equalizer.house.bedtime.new_title")
            : $t("equalizer.house.bedtime.edit_title")
        }}</DialogTitle>
        <DialogDescription>
          {{ $t("equalizer.house.bedtime.editor_help") }}
        </DialogDescription>
      </DialogHeader>

      <label class="flex flex-col gap-1 text-sm font-medium">
        {{ $t("equalizer.house.bedtime.name") }}
        <Input
          v-model="draft.name"
          class="h-11"
          :maxlength="MAX_NAME"
          :placeholder="$t('equalizer.house.bedtime.name_example')"
        />
      </label>

      <fieldset class="m-0 flex min-w-0 flex-col gap-2 border-0 p-0">
        <legend class="mb-1 text-sm font-medium">
          {{ $t("equalizer.house.bedtime.rooms") }}
        </legend>
        <div class="flex flex-wrap gap-2">
          <Button
            v-for="p in candidates"
            :key="p.player_id"
            :variant="draft.rooms.includes(p.player_id) ? 'default' : 'outline'"
            class="min-h-11"
            :aria-pressed="draft.rooms.includes(p.player_id)"
            @click="toggleRoom(p.player_id)"
          >
            <Check v-if="draft.rooms.includes(p.player_id)" class="size-4" />
            {{ p.name }}
          </Button>
        </div>
        <p
          v-if="draft.rooms.length > 1"
          class="m-0 text-xs text-muted-foreground"
        >
          {{
            $t("equalizer.house.bedtime.rooms_together", [
              nameOf(draft.rooms[0]),
            ])
          }}
        </p>
      </fieldset>

      <BedtimePlayAs
        v-model:play-as="draft.playAs"
        v-model:age="draft.age"
        v-model:remember="remember"
        :rooms="draft.rooms"
        :people="people"
        :name-of="nameOf"
      />

      <BedtimeChoices
        v-model:choices="draft.choices"
        v-model:order="draft.order"
        :setup="draft"
      />

      <div class="flex flex-col gap-2">
        <label class="flex items-center justify-between gap-3 text-sm">
          <span class="font-medium">{{
            $t("equalizer.house.bedtime.set_volume")
          }}</span>
          <Switch
            :model-value="draft.volume !== null"
            @update:model-value="(v) => (draft.volume = v ? 20 : null)"
          />
        </label>
        <div v-if="draft.volume !== null" class="flex items-center gap-3">
          <Slider
            class="min-h-11 flex-1"
            :model-value="[draft.volume]"
            :min="0"
            :max="100"
            :step="1"
            :thumb-label="$t('equalizer.house.bedtime.volume')"
            @update:model-value="(v) => v && (draft.volume = v[0])"
          />
          <span class="w-12 shrink-0 text-right text-sm tabular-nums"
            >{{ draft.volume }}&nbsp;%</span
          >
        </div>
        <p class="m-0 text-xs text-muted-foreground">
          {{ $t("equalizer.house.bedtime.volume_rule") }}
        </p>
      </div>

      <label class="flex flex-col gap-1 text-sm font-medium">
        {{ $t("equalizer.house.bedtime.timer") }}
        <div class="flex items-center gap-2">
          <NativeSelect
            :model-value="timerChoice"
            class="h-11 flex-1"
            @update:model-value="setTimer(String($event))"
          >
            <NativeSelectOption value="none">
              {{ $t("equalizer.house.bedtime.timer_none") }}
            </NativeSelectOption>
            <NativeSelectOption
              v-for="m in SLEEP_PRESETS"
              :key="m"
              :value="String(m)"
            >
              {{ $t("equalizer.house.sleep.minutes", [m]) }}
            </NativeSelectOption>
            <NativeSelectOption value="custom">
              {{ $t("equalizer.house.bedtime.timer_custom") }}
            </NativeSelectOption>
          </NativeSelect>
          <Input
            v-if="timerChoice === 'custom'"
            :model-value="draft.minutes ?? ''"
            type="number"
            inputmode="numeric"
            :min="MINUTES_RANGE.min"
            :max="MINUTES_RANGE.max"
            class="h-11 w-24"
            :aria-label="$t('equalizer.house.bedtime.timer_minutes')"
            @update:model-value="draft.minutes = cleanMinutes($event)"
          />
        </div>
        <span class="text-xs font-normal text-muted-foreground">{{
          draft.minutes
            ? $t("equalizer.house.bedtime.timer_help", [
                fadeMinutes(draft.minutes),
              ])
            : $t("equalizer.house.bedtime.timer_off_help")
        }}</span>
      </label>

      <DialogFooter class="gap-2">
        <Button
          variant="ghost"
          class="min-h-11"
          @click="emit('update:open', false)"
        >
          {{ $t("cancel") }}
        </Button>
        <Button class="min-h-11" :disabled="!valid" @click="save">
          {{ $t("equalizer.house.bedtime.save") }}
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>

<script setup lang="ts">
// Making or changing a bedtime setup. Claude AI, 2026-12-20.
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { api } from "@/plugins/api";
import { $t } from "@/plugins/i18n";
import { Check } from "@lucide/vue";
import { computed, ref, watch } from "vue";
import { sceneCandidates } from "../scenes/run";
import {
  cleanMinutes,
  fadeMinutes,
  MINUTES_RANGE,
  SLEEP_PRESETS,
} from "../sleep/timer";
import BedtimePlayAs from "./BedtimePlayAs.vue";
import BedtimeChoices from "./BedtimeChoices.vue";
import { emptyBedtime, MAX_NAME, type Bedtime } from "./data";

const props = defineProps<{
  open: boolean;
  setup: Bedtime | null;
  people: Record<string, string>;
  nameOf: (playerId: string) => string;
}>();
/** a room's person to set (user) or clear (null) */
export interface RoomPerson {
  room: string;
  user: string | null;
}
const emit = defineEmits<{
  "update:open": [open: boolean];
  save: [setup: Bedtime, person: RoomPerson | null];
}>();

const draft = ref<Bedtime>(emptyBedtime());
const isNew = computed(() => !props.setup);
const customTimer = ref(false);
const remember = ref(false);
watch(
  () => props.open,
  (open) => {
    if (!open) return;
    draft.value = props.setup
      ? (JSON.parse(JSON.stringify(props.setup)) as Bedtime)
      : emptyBedtime();
    const m = draft.value.minutes;
    customTimer.value =
      m !== null && !(SLEEP_PRESETS as readonly number[]).includes(m);
    const room = draft.value.rooms[0];
    remember.value =
      !!draft.value.playAs &&
      !!room &&
      props.people[room] === draft.value.playAs;
  },
  { immediate: true },
);

const candidates = computed(() => sceneCandidates(api.players));
function toggleRoom(id: string) {
  const rooms = draft.value.rooms;
  const at = rooms.indexOf(id);
  if (at >= 0) rooms.splice(at, 1);
  else rooms.push(id);
}

const timerChoice = computed(() =>
  draft.value.minutes === null
    ? "none"
    : customTimer.value
      ? "custom"
      : String(draft.value.minutes),
);
function setTimer(value: string) {
  customTimer.value = value === "custom";
  if (value === "none") draft.value.minutes = null;
  else if (value !== "custom") draft.value.minutes = Number(value);
  else draft.value.minutes ??= 30;
}

const valid = computed(
  () =>
    !!draft.value.name.trim() &&
    draft.value.rooms.length > 0 &&
    draft.value.choices.length > 0,
);
/** what changes about the first room's person */
function roomPerson(): RoomPerson | null {
  const room = draft.value.rooms[0];
  const user = draft.value.playAs;
  if (!room || !user) return null;
  if (remember.value) return { room, user };
  return props.people[room] === user ? { room, user: null } : null;
}
/** one choice has no order to pick */
function orderOf(b: Bedtime) {
  const order = b.choices.length > 1 ? b.order : "first";
  return { order, rotate: order !== "first" };
}

function save() {
  if (!valid.value) return;
  emit(
    "save",
    {
      ...draft.value,
      name: draft.value.name.trim(),
      ...orderOf(draft.value),
    },
    roomPerson(),
  );
}
</script>
