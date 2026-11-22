<template>
  <div
    class="sp-eq mx-auto flex w-full max-w-[1100px] flex-col gap-6 px-7 pb-16 pt-[calc(24px+var(--device-inset-top))] max-[600px]:px-4"
  >
    <header class="flex flex-col gap-1">
      <h1
        class="m-0 flex items-center gap-3 text-[clamp(1.6rem,3vw,2.2rem)] font-extrabold tracking-tight"
      >
        <SlidersHorizontal class="size-7 text-primary" />
        {{ $t("spotify.eq.title") }}
      </h1>
      <p class="m-0 text-sm text-muted-foreground">
        {{ $t("spotify.eq.subtitle") }}
      </p>
      <div class="mt-2">
        <Button variant="secondary" size="sm" @click="openMeasure(null)">
          <AudioLines class="size-4" />
          {{ $t("spotify.eq.measure.title") }}
        </Button>
      </div>
    </header>

    <EqPresetBar />

    <section class="rounded-lg bg-white/4 p-4 max-[600px]:p-3">
      <EqEditor v-model="current" />
    </section>

    <EqExtras v-model="current" />

    <div class="grid gap-4 lg:grid-cols-2">
      <EqAutoEq @imported="onImported" />
      <section class="flex flex-col gap-2 rounded-lg bg-white/4 p-4">
        <h3 class="m-0 text-base font-bold">{{ $t("spotify.eq.not_here") }}</h3>
        <ul class="m-0 list-disc pl-5 text-xs text-muted-foreground">
          <li v-for="key in NOT_HERE" :key="key">
            {{ $t(`spotify.eq.missing.${key}`) }}
          </li>
        </ul>
      </section>
    </div>

    <EqSpeakerList
      v-model:speakers="state.speakers"
      :model="current"
      :label="label"
      :start-from-speaker="startFromSpeaker"
      @load="onLoadFromSpeaker"
      @measure="openMeasure"
    />
    <RoomMeasureDialog
      v-model:open="measureOpen"
      :initial-player="measurePlayer"
      :current="current"
      @apply="onMeasured"
    />
  </div>
</template>

<script setup lang="ts">
import { $t } from "@/plugins/i18n";
import { Button } from "@/components/ui/button";
import { AudioLines, SlidersHorizontal } from "@lucide/vue";
import { computed, onMounted, ref } from "vue";
import { toast } from "vue-sonner";
import EqAutoEq from "./EqAutoEq.vue";
import EqEditor from "./EqEditor.vue";
import EqExtras from "./EqExtras.vue";
import EqPresetBar from "./EqPresetBar.vue";
import EqSpeakerList from "./EqSpeakerList.vue";
import RoomMeasureDialog from "./measure/RoomMeasureDialog.vue";
import { restorePendingDsp } from "./measure/session";
import type { EqModel } from "./model";
import { EQ_PREFERENCE_KEY, useEqualizer } from "./useEqualizer";
import { api } from "@/plugins/api";
import { store } from "@/plugins/store";

// what the desktop EQ this is ported from can do, but a speaker's DSP cannot
const NOT_HERE = [
  "spectrum",
  "per_app",
  "volume_loudness",
  "ab_test",
  "room",
  "virtual",
  "hearing",
];

const { state, setCurrent } = useEqualizer();
// nothing saved yet: start from a speaker's own EQ rather than a flat one, so
// applying right away never flattens it (Claude AI, 2026-11-21)
const startFromSpeaker = !(
  store.currentUser?.preferences?.[EQ_PREFERENCE_KEY] as
    { current?: unknown } | undefined
)?.current;

const current = computed<EqModel>({
  get: () => state.value.current,
  set: (model) => {
    state.value.current = model;
  },
});
const label = computed(() => state.value.presetName ?? $t("spotify.eq.title"));

function onImported(model: EqModel) {
  setCurrent({
    ...model,
    effects: state.value.current.effects,
    speakers: state.value.current.speakers,
  });
}
// ---------- room measurement ----------
const measureOpen = ref(false);
const measurePlayer = ref<string | null>(null);
function openMeasure(playerId: string | null) {
  measurePlayer.value = playerId;
  measureOpen.value = true;
}
function onMeasured(model: EqModel, speaker: string) {
  setCurrent(model);
  toast.success($t("spotify.eq.measure.applied", [speaker]));
}
// a measurement that switched a speaker's DSP off and never finished puts it back
onMounted(async () => {
  const id = await restorePendingDsp();
  if (id)
    toast.success(
      $t("spotify.eq.measure.restored", [api.players[id]?.name ?? id]),
    );
});

function onLoadFromSpeaker(model: EqModel, speaker: string) {
  setCurrent({ ...model, effects: state.value.current.effects });
  toast.success($t("spotify.eq.loaded_from_speaker", [speaker]));
}
</script>
