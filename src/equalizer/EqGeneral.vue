<template>
  <div class="flex flex-col gap-6">
    <header class="flex flex-col gap-1">
      <h1
        class="m-0 flex items-center gap-3 text-[clamp(1.6rem,3vw,2.2rem)] font-extrabold tracking-tight"
      >
        <SlidersHorizontal class="size-7 text-primary" />
        {{ $t("equalizer.title") }}
      </h1>
      <p class="m-0 text-sm text-muted-foreground">
        {{ $t("equalizer.subtitle") }}
      </p>
    </header>

    <!-- Equalizer: the house page (house/) -->
    <RouterLink
      :to="{ name: 'house' }"
      class="eq-target flex items-center gap-3 rounded-lg border bg-card p-4 text-foreground no-underline hover:bg-muted/50 max-[600px]:p-3"
    >
      <House class="size-6 shrink-0 text-primary" />
      <span class="flex min-w-0 flex-1 flex-col">
        <span class="font-bold">{{ $t("equalizer.house.title") }}</span>
        <span class="text-sm text-muted-foreground">{{
          $t("equalizer.house.subtitle")
        }}</span>
      </span>
      <ChevronRight class="size-4 shrink-0 text-muted-foreground" />
    </RouterLink>

    <section class="flex flex-col gap-3 rounded-lg border bg-card p-4">
      <div>
        <h2 class="m-0 text-lg font-bold">{{ $t("equalizer.room.rooms") }}</h2>
        <p class="m-0 mt-0.5 text-sm text-muted-foreground">
          {{ $t("equalizer.room.rooms_help") }}
        </p>
      </div>
      <ul
        class="m-0 grid list-none grid-cols-1 gap-2 p-0 @sm:grid-cols-2 @3xl:grid-cols-3 @6xl:grid-cols-4"
      >
        <li v-for="p in speakers" :key="p.player_id" class="min-w-0">
          <RouterLink
            :to="roomPage(p.player_id)"
            class="eq-target flex min-h-11 items-center gap-2 rounded-md border px-3 py-2.5 text-sm font-medium text-foreground no-underline hover:bg-muted/50"
          >
            <Speaker class="size-4 shrink-0 text-muted-foreground" />
            <span class="min-w-0 flex-1 truncate">{{ p.name }}</span>
            <ChevronRight class="size-4 shrink-0 text-muted-foreground" />
          </RouterLink>
        </li>
      </ul>
      <p v-if="away.length" class="m-0 text-sm text-muted-foreground">
        {{ $t("equalizer.room.away") }}
        <template v-for="(id, i) in away" :key="id"
          ><template v-if="i">, </template
          ><RouterLink :to="roomPage(id)" class="text-foreground underline">{{
            rooms.rooms[id].name ?? $t("equalizer.backup.unknown")
          }}</RouterLink></template
        >
      </p>
    </section>

    <EveningSection :speakers="speakers" />

    <LevelsCard />
    <EqPresetBar />
    <p v-if="current.room" class="m-0 rounded-md bg-amber-500/10 p-3 text-sm">
      {{ $t("equalizer.room.only_here", [ownerName]) }}
    </p>

    <section class="rounded-lg border bg-card p-4 max-[600px]:p-3">
      <EqEditor v-model="current" />
    </section>

    <EqExtras v-model="current" />

    <div class="grid gap-4 @3xl:grid-cols-2">
      <EqAutoEq @imported="onImported" />
      <section class="flex flex-col gap-2 rounded-lg border bg-card p-4">
        <h3 class="m-0 text-base font-bold">{{ $t("equalizer.not_here") }}</h3>
        <ul class="m-0 list-disc pl-5 text-xs text-muted-foreground">
          <li v-for="key in NOT_HERE" :key="key">
            {{ $t(`equalizer.missing.${key}`) }}
          </li>
        </ul>
      </section>
    </div>

    <EqSpeakerList
      v-model:speakers="state.speakers"
      :model="current"
      :label="label"
      :start-from-speaker="startFromSpeaker"
      @start="onStart"
      @load="onLoadFromSpeaker"
      @applied="saveCurrent"
    />
    <RoomsBackup />
    <UnsavedBar
      :unsaved="unsaved"
      :text="$t('equalizer.unsaved_changes')"
      :save="saveIt"
      :discard="discard"
    />
  </div>
</template>

<script setup lang="ts">
import { $t } from "@/plugins/i18n";
import { ChevronRight, House, SlidersHorizontal, Speaker } from "@lucide/vue";
import { computed, onMounted } from "vue";
import { toast } from "vue-sonner";
import EqAutoEq from "./EqAutoEq.vue";
import EqEditor from "./EqEditor.vue";
import EqExtras from "./EqExtras.vue";
import EqPresetBar from "./EqPresetBar.vue";
import EqSpeakerList from "./EqSpeakerList.vue";
import EveningSection from "./evening/EveningSection.vue";
import LevelsCard from "./levels/LevelsCard.vue";
import { restorePendingDsp } from "./measure/session";
import type { EqModel } from "./model";
import { roomEntries } from "./rooms/roomData";
import RoomsBackup from "./rooms/RoomsBackup.vue";
import { useRooms } from "./rooms/useRooms";
import UnsavedBar from "./saving/UnsavedBar.vue";
import { eqCandidates, roomPage } from "./speakers";
import { EQ_PREFERENCE_KEY, useEqualizer } from "./useEqualizer";
import { api } from "@/plugins/api";
import { store } from "@/plugins/store";

// what the desktop EQ this is ported from can do, but a speaker's DSP cannot
const NOT_HERE = [
  "spectrum",
  "per_app",
  "volume_loudness",
  "room",
  "virtual",
  "hearing",
];

const { state, unsaved, setCurrent, saveCurrent, discard } = useEqualizer();
async function saveIt() {
  const ok = await saveCurrent();
  if (ok) toast.success($t("equalizer.changes_saved"));
  return ok;
}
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
const label = computed(() => state.value.presetName ?? $t("equalizer.title"));

function onImported(model: EqModel) {
  setCurrent({
    ...model,
    effects: state.value.current.effects,
    speakers: state.value.current.speakers,
  });
}
const speakers = computed(() => eqCandidates(Object.values(api.players)));
const { state: rooms } = useRooms();
/** rooms with something saved whose speaker is not here */
const away = computed(() =>
  Object.keys(rooms.value.rooms).filter(
    (id) => !api.players[id] && roomEntries(rooms.value.rooms[id]).length,
  ),
);
const ownerName = computed(() => {
  const id = current.value.room ?? "";
  return api.players[id]?.name ?? $t("equalizer.room.unknown");
});
// a measurement that switched a speaker's DSP off and never finished puts it back
onMounted(async () => {
  const id = await restorePendingDsp();
  if (id)
    toast.success(
      $t("equalizer.measure.restored", [api.players[id]?.name ?? id]),
    );
});

/** The very first EQ comes from a speaker, unless something was made meanwhile. */
function onStart(model: EqModel, speaker: string) {
  if (unsaved.value) return;
  onLoadFromSpeaker(model, speaker);
  void saveCurrent();
}
function onLoadFromSpeaker(model: EqModel, speaker: string) {
  setCurrent({ ...model, effects: state.value.current.effects });
  toast.success($t("equalizer.loaded_from_speaker", [speaker]));
}
</script>
