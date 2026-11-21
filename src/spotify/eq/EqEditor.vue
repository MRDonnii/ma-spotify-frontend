<template>
  <div class="flex flex-col gap-4">
    <!-- toolbar -->
    <div class="flex flex-wrap items-center gap-2">
      <Button
        variant="ghost"
        size="icon-sm"
        :disabled="!undoStack.length"
        :aria-label="$t('spotify.eq.undo')"
        :title="$t('spotify.eq.undo')"
        @click="undo"
      >
        <Undo2 class="size-4" />
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        :disabled="!redoStack.length"
        :aria-label="$t('spotify.eq.redo')"
        :title="$t('spotify.eq.redo')"
        @click="redo"
      >
        <Redo2 class="size-4" />
      </Button>
      <Button variant="secondary" size="sm" @click="addBand()">
        <Plus class="size-4" />
        {{ $t("spotify.eq.add_band") }}
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger as-child>
          <Button variant="secondary" size="sm">
            <Wand2 class="size-4" />
            {{ $t("spotify.eq.sounds_wrong") }}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" class="max-w-80">
          <DropdownMenuItem
            v-for="fix in SOUND_FIXES"
            :key="fix.id"
            class="flex flex-col items-start gap-0.5"
            @click="applyFix(fix.move)"
          >
            <span class="font-medium">{{
              $t(`spotify.eq.fix.${fix.id}`)
            }}</span>
            <span class="text-xs text-muted-foreground">
              {{ $t(`spotify.eq.fix.${fix.id}_why`) }}
            </span>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <slot name="toolbar"></slot>
      <div class="ml-auto flex items-center gap-2">
        <span
          class="rounded-full px-2.5 py-1 text-xs font-semibold"
          :class="
            headroom.kind === 'clips'
              ? 'bg-amber-500/15 text-amber-400'
              : 'bg-white/8 text-muted-foreground'
          "
          :title="$t('spotify.eq.headroom_help')"
        >
          {{
            headroom.kind === "off"
              ? $t("spotify.eq.headroom_off")
              : headroom.kind === "clips"
                ? $t("spotify.eq.headroom_clips", [fmtDb(headroom.peak)])
                : $t("spotify.eq.headroom_ok", [
                    fmtDb(Math.min(0, headroom.peak)),
                  ])
          }}
        </span>
        <Switch
          :model-value="model.enabled"
          :aria-label="$t('spotify.eq.enabled')"
          @update:model-value="change({ enabled: $event })"
        />
      </div>
    </div>

    <EqGraph
      :model="model"
      :selected-id="selectedId"
      :height="graphHeight"
      @select="selectedId = $event"
      @drag-start="checkpoint"
      @drag="(id, v) => updateBand(id, v, false)"
      @q="(id, q) => slideBand(id, { q })"
      @add="(f, g) => addBand(f, g)"
    />
    <p class="-mt-2 text-xs text-muted-foreground">
      {{ $t("spotify.eq.graph_hint") }}
    </p>

    <!-- preamp -->
    <div class="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
      <div>
        <div class="mb-1 flex items-center justify-between text-sm">
          <span class="font-semibold">{{ $t("spotify.eq.preamp") }}</span>
          <span class="tabular-nums text-muted-foreground">
            {{ fmtSigned(model.preamp) }} dB
          </span>
        </div>
        <Slider
          :model-value="[model.preamp]"
          :min="-24"
          :max="6"
          :step="0.1"
          :thumb-label="$t('spotify.eq.preamp')"
          @update:model-value="(v) => v && slide({ preamp: v[0] })"
        />
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <Button
          variant="secondary"
          size="sm"
          :title="$t('spotify.eq.auto_help')"
          @click="autoPreamp"
        >
          {{ $t("spotify.eq.auto") }}
        </Button>
        <label class="flex items-center gap-2 text-sm">
          <Switch
            :model-value="!!model.autoBalance"
            :aria-label="$t('spotify.eq.balance_mode')"
            @update:model-value="setAutoBalance($event)"
          />
          <span :title="$t('spotify.eq.balance_mode_help')">
            {{ $t("spotify.eq.balance_mode") }}
          </span>
        </label>
        <label class="flex items-center gap-2 text-sm">
          <Switch
            :model-value="showEars"
            :aria-label="$t('spotify.eq.left_right')"
            :disabled="earsInUse"
            @update:model-value="earsOpen = $event"
          />
          {{ $t("spotify.eq.left_right") }}
        </label>
      </div>
    </div>
    <div v-if="showEars" class="flex flex-wrap gap-4 text-sm">
      <label v-for="ear in EARS" :key="ear" class="flex items-center gap-2">
        {{ $t("spotify.eq.ear_preamp", [$t(`spotify.eq.ear.${ear}`)]) }}
        <Input
          :model-value="model.earPreamp?.[ear] ?? 0"
          type="number"
          step="0.1"
          min="-24"
          max="0"
          class="h-8 w-20"
          @change="setEarPreamp(ear, $event)"
        />
        dB
      </label>
    </div>

    <!-- an imported GraphicEQ curve plays on top of the bands -->
    <div
      v-if="model.graphic?.length"
      class="flex flex-wrap items-center gap-2 rounded-md border border-white/8 px-3 py-2 text-sm"
    >
      <AudioWaveform class="size-4 text-primary" />
      <span class="flex-1">{{
        $t("spotify.eq.graphic_row", [model.graphic.length])
      }}</span>
      <Button variant="ghost" size="sm" @click="change({ graphic: undefined })">
        <Trash2 class="size-4" />
        {{ $t("spotify.eq.graphic_remove") }}
      </Button>
    </div>

    <!-- bands -->
    <div class="flex flex-col gap-2">
      <EqBandRow
        v-for="(band, i) in model.bands"
        :key="band.id"
        :band="band"
        :index="i"
        :selected="band.id === selectedId"
        :types="types"
        :show-ears="showEars"
        @select="selectedId = band.id"
        @remove="removeBand(band.id)"
        @change="(p) => updateBand(band.id, p)"
        @slide="(p) => slideBand(band.id, p)"
      />
      <p
        v-if="!model.bands.length"
        class="py-4 text-center text-sm text-muted-foreground"
      >
        {{ $t("spotify.eq.no_bands") }}
      </p>
    </div>
  </div>
</template>

<script setup lang="ts">
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { AudioWaveform, Plus, Redo2, Trash2, Undo2, Wand2 } from "@lucide/vue";
import { computed, ref, watch } from "vue";
import { balancedPreamp, floorBase, headroomInfo, safePreamp } from "./chain";
import EqBandRow from "./EqBandRow.vue";
import EqGraph from "./EqGraph.vue";
import { nativeBandType } from "./maDsp";
import {
  cloneModel,
  EQ_BAND_TYPES,
  newBand,
  usesEars,
  type EqBand,
  type EqEar,
  type EqModel,
} from "./model";
import { fixMove, SOUND_FIXES, type SoundFix } from "./presets";

const props = withDefaults(
  defineProps<{
    /** only what MA's parametric_eq plays (the per-speaker DSP settings) */
    native?: boolean;
    graphHeight?: number;
  }>(),
  { native: false, graphHeight: 260 },
);
const model = defineModel<EqModel>({ required: true });

const EARS: EqEar[] = ["L", "R"];
const UNDO_LIMIT = 100;
const SLIDE_GAP_MS = 700;

const types = computed(() =>
  props.native ? EQ_BAND_TYPES.filter(nativeBandType) : EQ_BAND_TYPES,
);
const selectedId = ref<string | null>(model.value.bands[0]?.id ?? null);
const earsOpen = ref(false);
const earsInUse = computed(() => usesEars(model.value));
const showEars = computed(() => earsOpen.value || earsInUse.value);
const headroom = computed(() => headroomInfo(model.value));

const fmtDb = (v: number) => (Math.round(Math.abs(v) * 10) / 10).toFixed(1);
const fmtSigned = (v: number) =>
  `${v > 0 ? "+" : ""}${(Math.round(v * 10) / 10).toFixed(1)}`;

// ---------- undo / redo ----------
const undoStack = ref<string[]>([]);
const redoStack = ref<string[]>([]);
let lastSlide = 0;

function checkpoint() {
  undoStack.value.push(JSON.stringify(model.value));
  if (undoStack.value.length > UNDO_LIMIT) undoStack.value.shift();
  redoStack.value = [];
}
function undo() {
  const prev = undoStack.value.pop();
  if (!prev) return;
  redoStack.value.push(JSON.stringify(model.value));
  lastEmitted = prev;
  model.value = JSON.parse(prev) as EqModel;
}
function redo() {
  const next = redoStack.value.pop();
  if (!next) return;
  undoStack.value.push(JSON.stringify(model.value));
  lastEmitted = next;
  model.value = JSON.parse(next) as EqModel;
}
// another EQ loaded from outside (a preset, an import): its history starts over
watch(
  () => model.value,
  (next) => {
    if (JSON.stringify(next) === lastEmitted) return;
    undoStack.value = [];
    redoStack.value = [];
    if (!next.bands.some((b) => b.id === selectedId.value)) {
      selectedId.value = next.bands[0]?.id ?? null;
    }
  },
);

// ---------- changes ----------
let lastEmitted = JSON.stringify(model.value);
/** Writes a new model; `balance` keeps the floor under the highest boost when on. */
function commit(next: EqModel, ownPreamp = false) {
  // with balance on, a moved preamp is the new floor; anything else keeps the floor
  if (next.autoBalance && !ownPreamp) {
    next.preamp = balancedPreamp(next, floorBase(model.value));
  }
  lastEmitted = JSON.stringify(next);
  model.value = next;
}
function change(patch: Partial<EqModel>) {
  checkpoint();
  commit({ ...cloneModel(model.value), ...patch }, "preamp" in patch);
}
function slide(patch: Partial<EqModel>) {
  const now = Date.now();
  if (now - lastSlide > SLIDE_GAP_MS) checkpoint();
  lastSlide = now;
  commit({ ...cloneModel(model.value), ...patch }, "preamp" in patch);
}
function updateBand(id: string, patch: Partial<EqBand>, undoable = true) {
  if (undoable) checkpoint();
  const next = cloneModel(model.value);
  next.bands = next.bands.map((b) => {
    if (b.id !== id) return b;
    const merged = { ...b, ...patch };
    for (const k of Object.keys(merged) as (keyof EqBand)[]) {
      if (merged[k] === undefined) delete merged[k];
    }
    return merged;
  });
  commit(next);
}
function slideBand(id: string, patch: Partial<EqBand>) {
  const now = Date.now();
  if (now - lastSlide > SLIDE_GAP_MS) checkpoint();
  lastSlide = now;
  updateBand(id, patch, false);
}
function addBand(freq = 1000, gain = 0) {
  checkpoint();
  const band = { ...newBand(freq), gain };
  const next = cloneModel(model.value);
  next.bands = [...next.bands, band].sort((a, b) => a.freq - b.freq);
  commit(next);
  selectedId.value = band.id;
}
function removeBand(id: string) {
  checkpoint();
  const next = cloneModel(model.value);
  next.bands = next.bands.filter((b) => b.id !== id);
  commit(next);
}
function applyFix(move: SoundFix["move"]) {
  checkpoint();
  commit(fixMove(cloneModel(model.value), move));
}
function autoPreamp() {
  change({ preamp: safePreamp(model.value), autoBalance: false });
}
function setAutoBalance(on: boolean) {
  checkpoint();
  const next = { ...cloneModel(model.value), autoBalance: on };
  if (on)
    next.preamp = balancedPreamp(next, Math.min(0, floorBase(model.value)));
  lastEmitted = JSON.stringify(next);
  model.value = next;
}
function setEarPreamp(ear: EqEar, e: Event) {
  const v = Math.max(
    -24,
    Math.min(0, Number((e.target as HTMLInputElement).value) || 0),
  );
  const earPreamp = { ...model.value.earPreamp, [ear]: v };
  if (!earPreamp.L) delete earPreamp.L;
  if (!earPreamp.R) delete earPreamp.R;
  change({ earPreamp: earPreamp.L || earPreamp.R ? earPreamp : undefined });
}
</script>
