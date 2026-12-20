<template>
  <li class="flex flex-col gap-1 border-b border-border py-3">
    <div class="flex items-baseline gap-3">
      <span class="min-w-0 flex-1 truncate font-medium">{{ player.name }}</span>
      <span class="shrink-0 text-xs text-muted-foreground tabular-nums">{{
        volumeText
      }}</span>
    </div>
    <p v-if="!limitable" class="m-0 text-xs text-muted-foreground">
      {{ $t("equalizer.evening.limit_no_volume") }}
    </p>
    <p v-else-if="failedToRead" class="m-0 text-xs text-destructive">
      {{ $t("equalizer.house.limits.read_failed") }}
    </p>
    <template v-else-if="limits">
      <div class="flex items-center gap-3">
        <span class="w-12 shrink-0 text-sm">{{
          $t("equalizer.house.limits.most")
        }}</span>
        <Slider
          class="min-h-11 flex-1"
          :model-value="[draft]"
          :min="RANGE.min"
          :max="RANGE.max"
          :step="RANGE.step"
          :disabled="!canWrite || saving"
          :thumb-label="$t('equalizer.house.limits.most_of', [player.name])"
          @update:model-value="(v) => v && (draft = v[0])"
          @value-commit="save"
        />
        <span class="w-14 shrink-0 text-right text-sm tabular-nums"
          >{{ draft }}&nbsp;%</span
        >
      </div>
      <p v-if="draft === 0" class="m-0 text-xs text-muted-foreground">
        {{ $t("equalizer.house.limits.silent") }}
      </p>
      <p
        v-if="limits.evening !== null"
        class="m-0 flex items-center gap-1.5 text-xs text-muted-foreground"
      >
        <MoonStar class="size-3.5 shrink-0" />
        {{ $t("equalizer.house.limits.evening_now", [limits.evening]) }}
      </p>
      <p
        class="m-0 min-h-4 text-xs"
        :class="
          note === 'failed' ? 'text-destructive' : 'text-muted-foreground'
        "
        aria-live="polite"
      >
        <Spinner v-if="saving" class="inline size-3" />
        <template v-else-if="note">{{
          $t(`equalizer.house.limits.${note}`)
        }}</template>
      </p>
    </template>
    <Spinner v-else class="size-4" />
  </li>
</template>

<script setup lang="ts">
// One room's highest volume. It is saved when the slider is let go. Claude AI, 2026-12-20.
import { Slider } from "@/components/ui/slider";
import { Spinner } from "@/components/ui/spinner";
import { api } from "@/plugins/api";
import { EventType, type Player } from "@/plugins/api/interfaces";
import { $t } from "@/plugins/i18n";
import { MoonStar } from "@lucide/vue";
import { computed, onBeforeUnmount, ref, watch } from "vue";
import { toast } from "vue-sonner";
import {
  canLimit,
  readLimits,
  setRoomLimit,
  type Limits,
} from "../../evening/control";
import { eveningState } from "../../evening/store";

const props = defineProps<{ player: Player; canWrite: boolean }>();
// Music Assistant takes 0-100 for max_volume; 0 keeps the room silent
const RANGE = { min: 0, max: 100, step: 5 } as const;
const NOTE_MS = 4000;

const limitable = computed(() => canLimit(props.player));
const limits = ref<Limits | null>(null);
const failedToRead = ref(false);
const draft = ref<number>(RANGE.max);
const saving = ref(false);
const note = ref<"saved" | "failed" | null>(null);

const volumeText = computed(() => {
  const p = props.player;
  if (!p.available) return $t("equalizer.offline");
  if (!limitable.value || p.volume_level === null) return "";
  return $t(
    p.volume_muted
      ? "equalizer.house.limits.volume_muted"
      : "equalizer.house.limits.volume_now",
    [Math.round(p.volume_level ?? 0)],
  );
});

async function look() {
  if (!limitable.value || saving.value) return;
  try {
    limits.value = await readLimits(props.player.player_id);
    draft.value = limits.value.room;
    failedToRead.value = false;
  } catch {
    failedToRead.value = true;
  }
}
// what another device or evening mode changes shows up here
watch(
  [limitable, () => eveningState.value.limits[props.player.player_id]],
  () => void look(),
  { immediate: true, deep: true },
);
const stop = api.subscribe(
  EventType.PLAYER_CONFIG_UPDATED,
  () => void look(),
  props.player.player_id,
);

let noteTimer: ReturnType<typeof setTimeout> | undefined;
function show(next: "saved" | "failed") {
  note.value = next;
  clearTimeout(noteTimer);
  noteTimer = setTimeout(() => (note.value = null), NOTE_MS);
}
onBeforeUnmount(() => {
  stop();
  clearTimeout(noteTimer);
});

async function save() {
  const value = draft.value;
  if (limits.value && value === limits.value.room) return;
  saving.value = true;
  try {
    await setRoomLimit(props.player.player_id, value);
    show("saved");
    toast.success(
      $t("equalizer.house.limits.saved_toast", [props.player.name, value]),
    );
  } catch (err) {
    show("failed");
    toast.error(
      $t("equalizer.house.limits.failed_toast", [
        props.player.name,
        (err as Error)?.message ?? String(err),
      ]),
    );
  } finally {
    saving.value = false;
    await look();
  }
}
</script>
