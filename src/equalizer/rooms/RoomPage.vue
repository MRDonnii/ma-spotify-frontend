<template>
  <div class="flex flex-col gap-6">
    <header class="flex flex-col gap-2">
      <RouterLink
        to="/equalizer"
        class="flex items-center gap-1 self-start text-sm text-muted-foreground no-underline hover:underline"
      >
        <ArrowLeft class="size-4" />{{ $t("equalizer.room.all") }}
      </RouterLink>
      <h1
        class="m-0 flex items-center gap-3 text-[clamp(1.6rem,3vw,2.2rem)] font-extrabold tracking-tight"
      >
        <SlidersHorizontal class="size-7 shrink-0 text-primary" />
        <span class="min-w-0 truncate">{{ page.name.value }}</span>
      </h1>
      <p v-if="!player" class="m-0 text-sm text-amber-600 dark:text-amber-400">
        {{ $t("equalizer.room.missing") }}
      </p>
      <p
        v-else-if="note"
        class="m-0 flex gap-1.5 text-sm text-amber-600 dark:text-amber-400"
      >
        <TriangleAlert class="mt-0.5 size-4 shrink-0" />
        {{ $t(`equalizer.group.${note}`) }}
      </p>
      <p v-if="renamedFrom" class="m-0 text-sm text-muted-foreground">
        {{ $t("equalizer.room.renamed", [renamedFrom]) }}
        <button
          type="button"
          class="text-primary underline"
          @click="movedOpen = true"
        >
          {{ $t("equalizer.room.moved") }}
        </button>
      </p>
      <p v-if="leads" class="m-0 text-sm text-muted-foreground">
        {{ $t("equalizer.room.leads", [page.name.value]) }}
      </p>
    </header>

    <template v-if="player">
      <MoveHere :player-id="playerId" />
      <div class="flex flex-wrap gap-2">
        <Button
          class="max-sm:w-full"
          :disabled="!canWrite || loading"
          @click="openMeasure(false)"
        >
          <AudioLines class="size-4" />
          {{ $t("equalizer.measure.title") }}
        </Button>
        <Button
          v-if="base && eqOn"
          variant="secondary"
          :disabled="!canWrite || loading"
          @click="openMeasure(true)"
        >
          <ClipboardCheck class="size-4" />
          {{ $t("equalizer.check.button") }}
        </Button>
        <Button
          v-if="eqOn && !note"
          variant="secondary"
          :disabled="!canWrite || loading"
          @click="openAb"
        >
          <ArrowLeftRight class="size-4" />
          {{ $t("equalizer.ab.button") }}
        </Button>
        <Button
          variant="secondary"
          :disabled="!canWrite || loading"
          @click="openMoves"
        >
          <Move class="size-4" />
          {{ $t("equalizer.moves.button") }}
        </Button>
        <Button
          v-if="hasLive"
          variant="ghost"
          :disabled="!canWrite || loading || busy"
          @click="movedOpen = true"
        >
          <Truck class="size-4" />
          {{ $t("equalizer.room.moved") }}
        </Button>
        <PlacementLink :player-id="playerId" />
      </div>
      <p v-if="!canWrite" class="m-0 text-sm text-muted-foreground">
        {{ $t("equalizer.no_permission") }}
      </p>
      <EveningNotice
        ref="evening"
        :player="player"
        :disabled="!canWrite || busy"
      />
      <RoomLevel
        :player-id="playerId"
        :config="page.dsp.value?.config"
        :disabled="!canWrite || loading || busy"
        @changed="page.read"
      />

      <!-- phone: one column. Tablet: what is saved above, side by side. Computer: a side
           column that stays in view next to the curve. -->
      <div class="grid items-start gap-6 @5xl:grid-cols-[minmax(0,1fr)_380px]">
        <div
          class="grid items-start gap-6 @2xl:grid-cols-2 @5xl:sticky @5xl:top-4 @5xl:col-start-2 @5xl:grid-cols-1"
        >
          <RoomTone
            v-if="page.activeVersion.value"
            :version="page.activeVersion.value.n"
            :tone="page.activeVersion.value.tone"
            :disabled="!canWrite || loading || busy"
            :save="page.setTone"
          />
          <RoomTaste
            :player-id="playerId"
            :page="page"
            :disabled="!canWrite || loading || busy"
          />

          <RoomVersions
            :entries="page.entries.value"
            :before="page.room.value.before"
            :active="page.active.value"
            :shown-id="page.shownId.value"
            :busy="busy || !canWrite"
            @show="show"
            @result="openResult"
            @use="page.switchBack"
            @use-before="page.switchToStart"
            @rename="page.rename"
            @remove="page.remove"
          />
        </div>
        <div
          class="flex min-w-0 flex-col gap-6 @5xl:col-start-1 @5xl:row-start-1"
        >
          <section
            ref="editor"
            class="flex scroll-mt-4 flex-col gap-4 rounded-lg border bg-card p-4 max-[600px]:p-3"
          >
            <div>
              <h2 class="m-0 text-lg font-bold">{{ editorTitle }}</h2>
              <p class="m-0 mt-0.5 text-sm text-muted-foreground">
                {{
                  differs
                    ? $t("equalizer.room.not_used", [page.name.value])
                    : $t("equalizer.room.playing", [page.name.value])
                }}
              </p>
            </div>
            <EqEditor v-model="page.model.value" :graph-height="graphHeight">
              <template #toolbar>
                <EqImportButton @imported="replace" />
                <PresetMenu :player-id="playerId" @choose="replace" />
              </template>
            </EqEditor>
            <div
              class="flex flex-wrap items-center gap-3"
              :class="{
                'eq-sticky -mx-2 rounded-md border bg-card p-2 shadow-lg':
                  differs && page.edited.value,
              }"
            >
              <Button
                class="max-sm:w-full"
                :disabled="
                  !canWrite ||
                  busy ||
                  loading ||
                  (!differs && page.active.value?.kind !== 'changed')
                "
                @click="page.use(page.model.value)"
              >
                <Spinner v-if="busy" class="size-4" />
                <Check v-else class="size-4" />
                {{ $t("equalizer.room.use", [page.name.value]) }}
              </Button>
              <Button
                v-if="differs && page.edited.value"
                variant="ghost"
                class="max-sm:w-full"
                :disabled="busy || loading"
                @click="page.showSpeaker"
              >
                {{ $t("equalizer.discard") }}
              </Button>
              <span class="text-xs text-muted-foreground max-sm:hidden">{{
                $t("equalizer.room.use_help")
              }}</span>
            </div>
          </section>
          <EqExtras v-model="page.model.value" />
          <LeaveGuard
            :unsaved="canWrite && differs && page.edited.value"
            :text="$t('equalizer.leave.room', [page.name.value])"
            :save-label="$t('equalizer.room.use', [page.name.value])"
            :save="() => page.use(page.model.value)"
            :discard="page.showSpeaker"
          />
          <CompareMeasurements
            v-if="measurementCount > 1"
            :player-id="playerId"
            :state="page.rooms.state.value"
            @profile="setProfile"
          />
        </div>
      </div>

      <RoomMeasureDialog
        v-model:open="measureOpen"
        :player-id="playerId"
        :room-name="page.name.value"
        :checking="checking"
        :moving="moving"
        :base="base"
        :stored="stored"
        :mics="page.rooms.state.value.mics"
        :active-version="page.activeVersion.value?.n"
        :applying="busy"
        :spots="spots"
        @measured="page.keepMeasurement"
        @apply="applyMeasured"
      >
        <template v-if="spots" #spot="{ index }">
          <MicSpot
            v-if="index < spots.length"
            :player-id="playerId"
            :count="spots.length"
            :index="index"
          />
        </template>
      </RoomMeasureDialog>
      <AbDialog
        v-model:open="abOpen"
        :player-id="playerId"
        :room-name="page.name.value"
        @closed="page.read"
      />
      <AlertDialog v-model:open="movedOpen">
        <AlertDialogContent class="eq-touch">
          <AlertDialogHeader>
            <AlertDialogTitle>{{
              $t("equalizer.room.moved_title", [page.name.value])
            }}</AlertDialogTitle>
            <AlertDialogDescription>{{
              $t("equalizer.room.moved_text")
            }}</AlertDialogDescription>
          </AlertDialogHeader>
          <SameRoomHint @start="openMoves" />
          <AlertDialogFooter>
            <AlertDialogCancel>{{ $t("cancel") }}</AlertDialogCancel>
            <AlertDialogAction @click="moved">{{
              $t("equalizer.room.moved")
            }}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </template>
    <!-- what is saved for a speaker that is not here (any more) can still be seen -->
    <template v-else-if="page.entries.value.length">
      <SameSpeaker
        :from="playerId"
        :name="page.name.value"
        @moved="router.replace(roomPage($event))"
      />
      <RoomVersions
        :entries="page.entries.value"
        :active="null"
        :shown-id="null"
        busy
        @rename="page.rename"
        @remove="page.remove"
      />
    </template>
  </div>
</template>

<script setup lang="ts">
import MoveHere from "../house/move/MoveHere.vue";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { api } from "@/plugins/api";
import { Scope } from "@/plugins/api/interfaces";
import { authManager } from "@/plugins/auth";
import { $t } from "@/plugins/i18n";
import {
  ArrowLeft,
  ArrowLeftRight,
  AudioLines,
  Check,
  ClipboardCheck,
  Move,
  SlidersHorizontal,
  TriangleAlert,
  Truck,
} from "@lucide/vue";
import { useWindowSize } from "@vueuse/core";
import { computed, defineAsyncComponent, ref, toRef, watch } from "vue";
import { useRouter } from "vue-router";
import AbDialog from "../AbDialog.vue";
import EqEditor from "../EqEditor.vue";
import EqExtras from "../EqExtras.vue";
import EqImportButton from "../EqImportButton.vue";
import EveningNotice from "../evening/EveningNotice.vue";
import RoomLevel from "../levels/RoomLevel.vue";
import type { MicProfile } from "../measure/micProfile";
import { POSITION_CHOICES, type Spot } from "../measure/positions";
import RoomMeasureDialog from "../measure/RoomMeasureDialog.vue";
import { hasEq } from "../hasEq";
import type { EqModel } from "../model";
import PlacementLink from "../placement/PlacementLink.vue";
import { adoptTry } from "../moves/adoptTry";
import SameRoomHint from "../moves/SameRoomHint.vue";
import type { ChosenTry } from "../moves/useMoves";
import { leaveRoom } from "../moves/useMoveStore";
import PresetMenu from "../PresetMenu.vue";
import LeaveGuard from "../saving/LeaveGuard.vue";
import { groupNote, leadsOthers, roomPage } from "../speakers";
import RoomTaste from "../taste/RoomTaste.vue";
import CompareMeasurements from "./CompareMeasurements.vue";
import type { RoomEntry, RoomMeasurement } from "./roomData";
import RoomTone from "./RoomTone.vue";
import RoomVersions from "./RoomVersions.vue";
import SameSpeaker from "./SameSpeaker.vue";
import { useRoomPage } from "./useRoomPage";

const props = defineProps<{ playerId: string }>();
const page = useRoomPage(toRef(props, "playerId"));
const router = useRouter();
const { loading, busy, differs } = page;

const player = computed(() => api.players[props.playerId]);
const note = computed(() => (player.value ? groupNote(player.value) : null));
const leads = computed(
  () => !note.value && !!player.value && leadsOthers(player.value),
);
const canWrite = computed(() =>
  authManager.hasScope(Scope.CONFIG_PLAYERS_WRITE),
);
const eqOn = computed(() => !!page.dsp.value && hasEq(page.dsp.value.config));
const measurementCount = computed(() =>
  Object.values(page.rooms.state.value.rooms).reduce(
    (n, r) => n + r.measurements.length,
    0,
  ),
);

const { height: windowHeight } = useWindowSize();
/** taller on a tall screen, but the first band stays in view below it */
const graphHeight = computed(() =>
  Math.round(Math.min(380, Math.max(240, windowHeight.value * 0.32))),
);
const editor = ref<HTMLElement>();
const editorTitle = computed(() => {
  const shown = page.entries.value.find((e) => e.id === page.shownId.value);
  return shown?.version
    ? $t("equalizer.room.version", [shown.version.n])
    : $t("equalizer.current_eq");
});
function show(entry: RoomEntry) {
  page.show(entry);
  editor.value?.scrollIntoView({ behavior: "smooth", block: "start" });
}
/** Another EQ into the editor; the room's own placement and effects stay. */
function replace(model: EqModel) {
  page.put({
    ...model,
    effects: page.model.value.effects,
    speakers: page.model.value.speakers,
  });
}

// ---------- measuring ----------
const movedOpen = ref(false);
const hasLive = computed(() => page.entries.value.some((e) => !e.archived));
/** the speaker's name when the EQ it plays was made, if it has another one now */
const renamedFrom = computed(() => {
  const v = page.activeVersion.value;
  return v?.speaker && !v.archived && v.speaker !== page.name.value
    ? v.speaker
    : null;
});
const measureOpen = ref(false);
// the places in the drawn room; the guide is only loaded when it is needed
const MicSpot = defineAsyncComponent(
  async () => (await import("../placement")).MicSpot,
);
const spots = ref<Spot[]>();
watch(measureOpen, async (isOpen) => {
  if (!isOpen) return;
  const id = props.playerId;
  spots.value = undefined;
  try {
    const { measureSpots } = await import("../placement");
    if (id === props.playerId)
      spots.value =
        measureSpots(id, Math.max(...POSITION_CHOICES)) ?? undefined;
  } catch {
    // the general texts per place are used instead
  }
});
const checking = ref(false);
const moving = ref(false);
const stored = ref<RoomMeasurement | null>(null);
const abOpen = ref(false);
/** what a check is held against: the measurement behind the version in use, else the latest */
const base = computed(() => {
  const list = page.entries.value.filter((e) => !e.archived);
  return (
    list.find((e) => e.id === page.activeVersion.value?.id)?.measurement ??
    list.find((e) => e.measurement)?.measurement ??
    null
  );
});
/** a check and a comparison are about the normal sound */
const evening = ref<InstanceType<typeof EveningNotice>>();
async function openAb() {
  await evening.value?.leave();
  abOpen.value = true;
}
async function openMeasure(check: boolean) {
  if (check) await evening.value?.leave();
  moving.value = false;
  checking.value = check;
  stored.value = null;
  measureOpen.value = true;
}
/** measured, moved and measured again in the same room */
function openMoves() {
  openMeasure(false);
  movedOpen.value = false;
  moving.value = true;
}
/** it stands in another room */
async function moved() {
  if (await page.moved()) await leaveRoom(props.playerId);
}
function openResult(entry: RoomEntry) {
  moving.value = false;
  checking.value = false;
  stored.value = entry.measurement ?? null;
  measureOpen.value = true;
}
async function applyMeasured(
  model: EqModel,
  measurementId: string,
  chosen?: ChosenTry,
) {
  const used = chosen
    ? await adoptTry(page, props.playerId, model, chosen)
    : await page.use(model, measurementId);
  if (used) measureOpen.value = false;
}

const setProfile = (key: string, profile: MicProfile | null) =>
  void page.rooms.update((s) => {
    const { [key]: _old, ...mics } = s.mics;
    return { ...s, mics: profile ? { ...mics, [key]: profile } : mics };
  });
</script>
