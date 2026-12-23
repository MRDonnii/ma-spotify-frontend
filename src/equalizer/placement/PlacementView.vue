<template>
  <div
    class="eq-root @container mx-auto flex w-full max-w-[1440px] flex-col gap-5 max-sm:gap-3.5 px-7 pb-16 pt-[calc(24px+var(--device-inset-top))] max-[600px]:px-4 max-[600px]:pt-[calc(14px+var(--device-inset-top))]"
  >
    <header class="flex flex-col gap-2">
      <RouterLink
        :to="roomPage(playerId)"
        class="flex items-center gap-1 self-start text-sm text-muted-foreground no-underline hover:underline"
      >
        <ArrowLeft class="size-4" />{{ pt("page.back", [playerName]) }}
      </RouterLink>
      <h1
        class="m-0 flex items-center gap-3 text-[clamp(1.35rem,3vw,2.2rem)] font-extrabold tracking-tight"
      >
        <Armchair class="size-7 shrink-0 text-primary max-[400px]:hidden" />
        {{ pt("page.title") }}
      </h1>
    </header>

    <SpeakerPicker
      v-if="!data || !speaker || choosing"
      :suggested="suggested"
      :current="data?.speaker ?? null"
      @choose="choose"
    />
    <Button
      v-if="data && choosing"
      variant="ghost"
      class="self-start"
      @click="choosing = false"
    >
      {{ $t("cancel") }}
    </Button>

    <template v-if="data && speaker && page.plan.value && mics && !choosing">
      <div class="flex flex-wrap items-center gap-x-3 gap-y-2">
        <SpeakerIcon
          :type="speaker.type"
          class="size-10 shrink-0 text-primary"
        />
        <div class="min-w-0 flex-1">
          <p class="m-0 truncate font-bold">
            {{ speakerTitle(speaker, isDanish()) }}
          </p>
          <p class="m-0 text-sm text-muted-foreground">
            <span class="whitespace-nowrap">{{
              pt(`type.${speaker.type}`)
            }}</span>
            <span class="max-sm:hidden"> · </span>
            <span class="whitespace-nowrap max-sm:block">{{
              pt(`header.${speaker.own ? "own" : speaker.entry.confidence}`)
            }}</span>
          </p>
        </div>
        <Button variant="secondary" @click="choosing = true">
          <Pencil class="size-4" />{{ pt("page.change") }}
        </Button>
        <label
          v-if="speaker.canPair"
          class="flex w-full items-center gap-3 text-sm"
        >
          <Switch
            :model-value="data.asPair"
            @update:model-value="page.setPair"
          />
          {{ pt("page.as_pair") }}
        </label>
      </div>

      <div
        class="grid items-start gap-5 @3xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]"
      >
        <section
          class="flex min-w-0 flex-col gap-3 rounded-lg border bg-card p-4 @3xl:sticky @3xl:top-4 max-[600px]:p-2.5"
        >
          <div
            class="grid grid-cols-3 gap-1 rounded-lg bg-muted p-1"
            role="group"
            :aria-label="pt('page.tabs')"
          >
            <button
              v-for="m in MODES"
              :key="m.id"
              type="button"
              class="flex min-h-11 items-center justify-center gap-1.5 rounded-md border-0 px-1 text-sm font-semibold outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/50"
              :class="
                page.mode.value === m.id
                  ? 'bg-card text-foreground shadow-sm'
                  : 'bg-transparent text-muted-foreground'
              "
              :aria-pressed="page.mode.value === m.id"
              @click="page.mode.value = m.id"
            >
              <component :is="m.icon" class="size-4 max-[380px]:hidden" />
              {{ pt(`page.${m.id}`) }}
            </button>
          </div>
          <div class="-my-1.5 flex items-center justify-between gap-2">
            <button
              type="button"
              class="flex min-h-9 items-center gap-1.5 rounded-md border-0 bg-transparent px-1 text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
              :aria-expanded="sizing"
              @click="sizing = !sizing"
            >
              <Ruler class="size-4" />
              {{
                pt("page.room_size", [
                  metres(data.layout.room.width),
                  metres(data.layout.room.length),
                ])
              }}
              <ChevronDown
                class="size-4 transition-transform"
                :class="{ 'rotate-180': sizing }"
              />
            </button>
            <Button
              variant="ghost"
              size="sm"
              :disabled="!page.canUndo.value"
              @click="page.undo"
            >
              <Undo2 class="size-4" />{{ pt("page.undo") }}
            </Button>
          </div>
          <RoomSize
            v-if="sizing"
            class="rounded-md border p-3"
            :room="data.layout.room"
            @change="(room) => page.change((p) => withRoomSize(p, room))"
          />
          <RoomEditor
            ref="drawing"
            v-model:selected="selected"
            class="scroll-mt-3"
            :page="page"
            :points="mics.points"
            :marks="marks"
            @turn="(id) => turn(id, TURN_STEP)"
            @remove="remove"
          />
          <p
            v-if="!page.canUndo.value || page.mode.value !== 'speakers'"
            class="m-0 text-center text-xs text-muted-foreground"
          >
            {{ pt(`page.hint_${page.mode.value}`) }}
          </p>
          <template v-if="page.mode.value === 'speakers'">
            <Button class="w-full" @click="page.showBest(moveSeat)">
              <Sparkles class="size-4" />{{ pt("best.button") }}
            </Button>
            <div
              v-if="page.best.value"
              class="flex flex-col gap-3 rounded-md bg-muted p-3 text-sm"
              role="status"
            >
              <div v-if="compromises.length">
                <p class="m-0 font-semibold">{{ pt("best.compromise") }}</p>
                <ul class="m-0 mt-1 flex list-disc flex-col gap-1 pl-5">
                  <li v-for="r in compromises" :key="r.id">
                    {{ titleText(r.measure, r.both) }}:
                    {{ valueText(r.measure) }}. {{ adviceText(r.measure) }}
                  </li>
                </ul>
              </div>
              <p v-else class="m-0 flex items-start gap-2">
                <CircleCheck class="mt-0.5 size-4 shrink-0 text-emerald-600" />
                {{ pt("best.fits") }}
              </p>
              <label class="flex items-center gap-3">
                <Switch
                  :model-value="moveSeat"
                  @update:model-value="
                    (on) => {
                      seatChoice = on;
                      page.undo();
                      page.showBest(on);
                    }
                  "
                />{{ pt("best.move_seat") }}
              </label>
            </div>
          </template>
        </section>

        <div class="flex min-w-0 flex-col gap-5">
          <template v-if="page.mode.value === 'speakers'">
            <StepGuide
              v-model:focus="page.focus.value"
              :steps="speaker.entry.steps"
              :done="data.done"
              :measures="page.measures.value"
              :torch="torch"
              @tick="page.toggleStep"
              @open="showDrawing"
            />
            <MeasureList :measures="page.measures.value" />
            <ExactNumbers
              :data="data"
              :speaker="speaker"
              @change="page.change"
            />
            <AcousticsCard
              :player-id="playerId"
              :layout="data.layout"
              :speaker="speaker"
            />
            <SpeakerFacts :speaker="speaker" />
          </template>
          <FurniturePanel
            v-else-if="page.mode.value === 'room'"
            v-model:selected="selected"
            :data="data"
            :plan="page.plan.value"
            :advice="advice"
            @change="page.change"
            @add="add"
            @start="(room) => page.change((p) => withRoomStart(p, room))"
            @turn="turn"
            @copy="copy"
            @remove="remove"
          />
          <MicPanel v-else :data="data" :mics="mics" @change="page.change" />
        </div>
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
// Where the speakers should stand: /equalizer/<player id>/placement. Claude AI, 2026-12-20.
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { api } from "@/plugins/api";
import { $t } from "@/plugins/i18n";
import {
  Armchair,
  ArrowLeft,
  ChevronDown,
  CircleCheck,
  Mic,
  Pencil,
  Ruler,
  Sparkles,
  Speaker as SpeakerSymbol,
  Undo2,
} from "@lucide/vue";
import { computed, ref, watch } from "vue";
import { useRoute } from "vue-router";
import "../equalizer.css";
import { guardScrolling } from "../saving/scrollGuard";
import { roomAdvice } from "../roomplan/advice";
import type { FurnitureKind, Opening } from "../roomplan/types";
import { roomPage } from "../speakers";
import AcousticsCard from "./AcousticsCard.vue";
import { matchModel } from "./catalogue";
import ExactNumbers from "./ExactNumbers.vue";
import {
  copyOf,
  newFurniture,
  newOpening,
  OPENING_KINDS,
  TURN_STEP,
} from "./furniture";
import FurniturePanel from "./FurniturePanel.vue";
import { angleTo } from "./layout";
import MeasureList from "./MeasureList.vue";
import MicPanel from "./MicPanel.vue";
import { micPlan } from "./micPlan";
import { roomSpace, withRoomSize, withRoomStart } from "./placementData";
import { speakerTitle, type SpeakerChoice } from "./resolve";
import RoomEditor from "./RoomEditor.vue";
import RoomSize from "./RoomSize.vue";
import { adviceText, measureRows, titleText, valueText } from "./sentences";
import SpeakerFacts from "./SpeakerFacts.vue";
import SpeakerIcon from "./SpeakerIcon.vue";
import SpeakerPicker from "./SpeakerPicker.vue";
import StepGuide from "./StepGuide.vue";
import { isDanish, metres, pt } from "./text";
import { usePlacementPage } from "./usePlacementPage";

guardScrolling();

const route = useRoute();
const playerId = computed(() => String(route.params.playerId ?? ""));
const player = computed(() => api.players[playerId.value]);
const playerName = computed(() => player.value?.name ?? playerId.value);
const page = usePlacementPage(playerId);
const { data, speaker } = page;

const MODES = [
  { id: "speakers", icon: SpeakerSymbol },
  { id: "room", icon: Armchair },
  { id: "mics", icon: Mic },
] as const;
const choosing = ref(false);
const sizing = ref(false);
const selected = ref<string | null>(null);
watch(playerId, () => {
  choosing.value = false;
  sizing.value = false;
  selected.value = null;
});

const suggested = computed(() =>
  matchModel(
    player.value?.device_info?.model,
    player.value?.device_info?.manufacturer,
  ),
);
function choose(choice: SpeakerChoice) {
  page.choose(choice);
  choosing.value = false;
}

/** a sofa is heavier to move than a speaker */
const seatChoice = ref<boolean | null>(null);
const moveSeat = computed(
  () => seatChoice.value ?? !data.value?.furniture.length,
);
const compromises = computed(() =>
  measureRows(page.best.value?.compromises ?? []),
);
const torch = computed(() => {
  const s = speaker.value;
  const layout = data.value?.layout;
  if (!s?.entry.placement.torchCheck || !layout) return null;
  return {
    spread: s.spread,
    angles: layout.speakers.map(
      (spot, i) => angleTo(layout, i, layout.seat) - spot.toe,
    ),
  };
});
const advice = computed(() =>
  page.plan.value ? roomAdvice(page.plan.value) : [],
);
const marks = computed(() =>
  advice.value.flatMap((a, i) => (a.at ? [{ ...a.at, n: i + 1 }] : [])),
);
const mics = computed(() => data.value && micPlan(data.value));

// on a phone the drawing may have gone out of sight above the steps
const drawing = ref<{ $el: HTMLElement }>();
function showDrawing() {
  const el = drawing.value?.$el;
  if (el && el.getBoundingClientRect().top < 0)
    el.scrollIntoView({ behavior: "smooth", block: "start" });
}

// ---------- furniture ----------
const isOpening = (
  kind: FurnitureKind | Opening["kind"],
): kind is Opening["kind"] => (OPENING_KINDS as string[]).includes(kind);
function add(kind: FurnitureKind | Opening["kind"]) {
  if (!data.value) return;
  const room = roomSpace(data.value);
  if (isOpening(kind)) {
    const opening = newOpening(kind, room);
    page.change((p) => ({ ...p, openings: [...p.openings, opening] }));
    selected.value = opening.id;
    return;
  }
  const thing = newFurniture(kind, room);
  page.change((p) => ({ ...p, furniture: [...p.furniture, thing] }));
  selected.value = thing.id;
}
const turn = (id: string, degrees: number) =>
  page.change((p) => ({
    ...p,
    furniture: p.furniture.map((f) =>
      f.id === id ? { ...f, rotation: f.rotation + degrees } : f,
    ),
  }));
function copy(id: string) {
  const thing = data.value?.furniture.find((f) => f.id === id);
  if (!thing || !data.value) return;
  const second = copyOf(thing, roomSpace(data.value));
  page.change((p) => ({ ...p, furniture: [...p.furniture, second] }));
  selected.value = second.id;
}
function remove(id: string) {
  page.change((p) => ({
    ...p,
    furniture: p.furniture.filter((f) => f.id !== id),
    openings: p.openings.filter((o) => o.id !== id),
  }));
  if (selected.value === id) selected.value = null;
}
</script>
