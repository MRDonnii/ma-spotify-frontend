<template>
  <div class="flex min-w-0 max-w-2xl flex-col gap-4">
    <div class="flex flex-col gap-2">
      <label
        class="flex flex-col gap-1 text-sm [&>[data-slot=native-select-wrapper]]:w-full"
      >
        {{ $t("equalizer.evening.applies_to") }}
        <NativeSelect v-model="target" :disabled="unsaved" class="h-11 text-sm">
          <NativeSelectOption value="">{{
            $t("equalizer.evening.all_speakers")
          }}</NativeSelectOption>
          <NativeSelectOption
            v-for="p in speakers"
            :key="p.player_id"
            :value="p.player_id"
          >
            {{ p.name
            }}{{
              state.own[p.player_id] ? $t("equalizer.evening.own_mark") : ""
            }}
          </NativeSelectOption>
        </NativeSelect>
      </label>
      <button
        v-if="target && state.own[target]"
        type="button"
        class="min-h-11 self-start text-left text-sm text-primary underline"
        @click="sameAsAll"
      >
        {{ $t("equalizer.evening.same_as_all") }}
      </button>
    </div>

    <div
      role="radiogroup"
      :aria-label="$t('equalizer.evening.strength')"
      class="grid grid-cols-3 gap-2"
    >
      <button
        v-for="s in STRENGTHS"
        :key="s"
        type="button"
        role="radio"
        :aria-checked="draft.strength === s"
        class="min-h-11 rounded-md border px-2 text-sm font-medium outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
        :class="
          draft.strength === s
            ? 'border-primary bg-primary/10 text-primary'
            : 'hover:bg-muted/50'
        "
        @click="choose(s)"
      >
        {{ $t(`equalizer.evening.strength_${s}`) }}
      </button>
    </div>

    <div v-for="key in TONES" :key="key">
      <div class="mb-1 flex justify-between text-sm">
        <span>{{ $t(`equalizer.evening.${key}`) }}</span>
        <span class="tabular-nums text-muted-foreground">
          {{ draft[key].toFixed(1) }} dB
        </span>
      </div>
      <Slider
        class="min-h-11"
        :model-value="[draft[key]]"
        :min="RANGES[key].min"
        :max="RANGES[key].max"
        :step="0.5"
        :thumb-label="$t(`equalizer.evening.${key}`)"
        @update:model-value="(v) => v && (draft[key] = v[0])"
      />
    </div>

    <label class="flex min-h-11 items-center gap-3 text-sm">
      <span class="min-w-0 flex-1">
        {{ $t("equalizer.evening.compressor") }}
        <span class="block text-xs text-muted-foreground">{{
          $t("equalizer.evening.compressor_help")
        }}</span>
      </span>
      <Switch v-model="draft.compressor" />
    </label>
    <div>
      <label class="flex min-h-11 items-center gap-3 text-sm">
        <span class="min-w-0 flex-1">
          {{ $t("equalizer.evening.max_volume") }}
          <span class="block text-xs text-muted-foreground">{{
            noVolume
              ? $t("equalizer.evening.max_volume_none")
              : $t("equalizer.evening.max_volume_help")
          }}</span>
        </span>
        <Switch
          :model-value="draft.maxVolume !== null"
          :disabled="noVolume"
          @update:model-value="
            (v) => (draft.maxVolume = v ? capEvening(START_VOLUME, room) : null)
          "
        />
      </label>
      <div v-if="draft.maxVolume !== null" class="flex items-center gap-3">
        <Slider
          class="min-h-11"
          :model-value="[shownMax]"
          :min="MAX_VOLUME_RANGE.min"
          :max="top"
          :step="5"
          :disabled="top <= MAX_VOLUME_RANGE.min"
          :thumb-label="$t('equalizer.evening.max_volume')"
          @update:model-value="(v) => v && (draft.maxVolume = v[0])"
        />
        <span class="w-12 shrink-0 text-right text-sm tabular-nums"
          >{{ shownMax }} %</span
        >
      </div>
      <p
        v-if="draft.maxVolume !== null && capped"
        class="m-0 mt-1 text-xs text-muted-foreground"
      >
        {{ $t("equalizer.evening.max_volume_cap", [room]) }}
      </p>
      <p v-if="!noVolume" class="m-0 mt-1 text-xs text-muted-foreground">
        {{ $t("equalizer.evening.volume_rule") }}
      </p>
    </div>
    <UnsavedBar
      inline
      :unsaved="unsaved"
      :text="$t('equalizer.evening.unsaved')"
      :save="save"
      :discard="show"
    />
  </div>
</template>

<script setup lang="ts">
// How evening mode sounds, for all speakers or one. A speaker that plays in evening mode gets
// the new sound when it is saved, which interrupts its music. Claude AI, 2026-12-20.
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import type { Player } from "@/plugins/api/interfaces";
import { $t } from "@/plugins/i18n";
import { computed, reactive, ref, watch } from "vue";
import { toast } from "vue-sonner";
import UnsavedBar from "../saving/UnsavedBar.vue";
import { hasVolume, readEvening, roomLimit, switchEvening } from "./control";
import {
  BASS_RANGE,
  MAX_VOLUME_RANGE,
  SOUNDS,
  STRENGTHS,
  TREBLE_RANGE,
  type EveningSound,
  type Strength,
} from "./layer";
import { capEvening, eveningTop } from "./rule";
import { soundFor, without } from "./state";
import { eveningState as state, updateEvening } from "./store";

const props = defineProps<{ speakers: Player[] }>();
const TONES = ["bass", "treble"] as const;
const RANGES = { bass: BASS_RANGE, treble: TREBLE_RANGE };
const START_VOLUME = 40;

/** a speaker, or "" for all that have no sound of their own */
const target = ref("");
const stored = computed<EveningSound>(() =>
  target.value ? soundFor(state.value, target.value) : state.value.sound,
);
const draft = reactive<EveningSound>({ ...stored.value });
const text = (s: EveningSound) =>
  JSON.stringify([s.strength, s.bass, s.treble, s.compressor, s.maxVolume]);
const unsaved = computed(() => text(draft) !== text(stored.value));
const show = () => void Object.assign(draft, stored.value);
// what is being changed is not pulled away by the same sound read once more
watch([target, () => text(stored.value)], show);
const noVolume = computed(
  () =>
    !!target.value &&
    !hasVolume(props.speakers.find((p) => p.player_id === target.value)),
);

// the one rule: an evening limit is never above the room's own
const FULL_VOLUME = 100;
const room = ref(FULL_VOLUME);
watch(
  target,
  async (id) => {
    room.value = FULL_VOLUME;
    if (!id || noVolume.value) return;
    const limit = await roomLimit(id).catch(() => FULL_VOLUME);
    if (target.value === id) room.value = limit;
  },
  { immediate: true },
);
const top = computed(() => eveningTop(room.value));
const capped = computed(() => top.value < MAX_VOLUME_RANGE.max);
const shownMax = computed(() =>
  capEvening(draft.maxVolume ?? START_VOLUME, room.value),
);

async function apply(ids: string[]) {
  await Promise.all(
    ids.map(async (id) => {
      try {
        if (await readEvening(id)) await switchEvening(id, true);
      } catch (err) {
        toast.error(
          $t("equalizer.evening.failed", [
            props.speakers.find((p) => p.player_id === id)?.name ?? id,
            (err as Error)?.message ?? String(err),
          ]),
        );
      }
    }),
  );
}
const here = () =>
  props.speakers.filter((p) => p.available).map((p) => p.player_id);

async function save(): Promise<boolean> {
  if (draft.maxVolume !== null)
    draft.maxVolume = capEvening(draft.maxVolume, room.value);
  const id = target.value;
  const sound = { ...draft };
  const ok = await updateEvening((s) =>
    id ? { ...s, own: { ...s.own, [id]: sound } } : { ...s, sound },
  );
  if (ok) await apply(id ? [id] : here().filter((p) => !state.value.own[p]));
  return ok;
}
function choose(strength: Strength) {
  Object.assign(draft, { strength, ...SOUNDS[strength] });
}
async function sameAsAll() {
  const id = target.value;
  if (await updateEvening((s) => ({ ...s, own: without(s.own, id) })))
    await apply([id]);
}
</script>
