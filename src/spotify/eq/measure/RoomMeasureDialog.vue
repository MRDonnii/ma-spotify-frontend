<template>
  <Dialog :open="open" @update:open="(v) => !busy && (open = v)">
    <DialogContent class="max-h-[92svh] overflow-y-auto sm:max-w-[720px]">
      <DialogHeader>
        <DialogTitle class="flex items-center gap-2">
          <AudioLines class="size-5 text-primary" />
          {{ $t("spotify.eq.measure.title") }}
        </DialogTitle>
        <DialogDescription>{{
          $t("spotify.eq.measure.intro")
        }}</DialogDescription>
      </DialogHeader>

      <!-- 1. setup -->
      <div v-if="step === 'setup'" class="flex flex-col gap-4">
        <div
          v-if="!secure"
          class="rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm"
        >
          <p class="m-0 font-semibold text-amber-400">
            {{ $t("spotify.eq.measure.https_title") }}
          </p>
          <p class="m-0 mt-1">{{ $t("spotify.eq.measure.https_help") }}</p>
        </div>
        <label class="flex flex-col gap-1 text-sm">
          {{ $t("spotify.eq.measure.speaker") }}
          <NativeSelect v-model="playerId" class="h-9 text-sm">
            <NativeSelectOption
              v-for="p in candidates"
              :key="p.player_id"
              :value="p.player_id"
            >
              {{ p.name }}
            </NativeSelectOption>
          </NativeSelect>
        </label>
        <p v-if="note" class="m-0 flex gap-1.5 text-sm text-amber-400">
          <TriangleAlert class="mt-0.5 size-4 shrink-0" />{{
            $t(`spotify.eq.measure.group_${note}`)
          }}
        </p>
        <div class="flex flex-wrap items-end gap-2">
          <label class="flex min-w-56 flex-1 flex-col gap-1 text-sm">
            {{ $t("spotify.eq.measure.mic") }}
            <NativeSelect
              v-model="micId"
              class="h-9 text-sm"
              :disabled="!mics.length"
            >
              <NativeSelectOption v-if="!mics.length" value="">
                {{ $t("spotify.eq.measure.mic_none") }}
              </NativeSelectOption>
              <NativeSelectOption
                v-for="(m, i) in mics"
                :key="m.deviceId"
                :value="m.deviceId"
              >
                {{ m.label || `${$t("spotify.eq.measure.mic")} ${i + 1}` }}
              </NativeSelectOption>
            </NativeSelect>
          </label>
          <Button
            variant="secondary"
            :disabled="!secure || opening"
            @click="startMic"
          >
            <Mic class="size-4" />
            {{
              mic
                ? $t("spotify.eq.measure.mic_ready")
                : $t("spotify.eq.measure.mic_allow")
            }}
          </Button>
        </div>
        <MeterBar v-if="mic" :level="level" />
        <p class="m-0 text-xs text-muted-foreground">
          {{ $t("spotify.eq.measure.mic_help") }}
        </p>
        <div class="flex flex-wrap items-center gap-3 text-sm">
          <Button variant="ghost" size="sm" @click="calInput?.click()">
            <FileUp class="size-4" />
            {{ calName || $t("spotify.eq.measure.calibration") }}
          </Button>
          <input
            ref="calInput"
            type="file"
            class="hidden"
            accept=".txt,.cal,.frd,text/plain"
            @change="loadCalibration"
          />
          <label class="flex items-center gap-2">
            {{ $t("spotify.eq.measure.positions") }}
            <NativeSelect v-model="positions" class="h-8 w-20 text-sm">
              <NativeSelectOption
                v-for="n in [1, 3, 4, 5]"
                :key="n"
                :value="n"
                >{{ n }}</NativeSelectOption
              >
            </NativeSelect>
          </label>
        </div>
        <div v-if="dsp" class="rounded-md bg-white/5 p-3 text-sm">
          <p
            v-if="
              !dsp.config.enabled || !dsp.config.filters.some((f) => f.enabled)
            "
            class="m-0"
          >
            {{ $t("spotify.eq.measure.dsp_none") }}
          </p>
          <p v-else-if="!dsp.unknown.length" class="m-0">
            {{ $t("spotify.eq.measure.dsp_modelled") }}
          </p>
          <label v-else class="flex items-start gap-2">
            <Checkbox
              :model-value="dspOff"
              class="mt-0.5"
              @update:model-value="dspOff = $event === true"
            />
            <span>{{
              $t("spotify.eq.measure.dsp_off", [dsp.unknown.join(", ")])
            }}</span>
          </label>
        </div>
        <ul class="m-0 list-disc pl-5 text-xs text-muted-foreground">
          <li>{{ $t("spotify.eq.measure.warn_music") }}</li>
          <li>{{ $t("spotify.eq.measure.warn_volume") }}</li>
          <li>{{ $t("spotify.eq.measure.warn_quiet") }}</li>
        </ul>
        <DialogFooter class="gap-2">
          <Button v-if="stored" variant="ghost" @click="showStored">
            {{
              $t("spotify.eq.measure.show_last", [
                new Date(stored.date).toLocaleDateString(),
              ])
            }}
          </Button>
          <Button :disabled="!canStart" @click="step = 'measure'">
            {{ $t("spotify.eq.measure.start") }}
          </Button>
        </DialogFooter>
      </div>

      <!-- 2. one position after the other -->
      <div v-else-if="step === 'measure'" class="flex flex-col gap-4">
        <p class="m-0 text-base font-semibold">
          {{ $t("spotify.eq.measure.position", [done.length + 1, positions]) }}
        </p>
        <p class="m-0 text-sm text-muted-foreground">
          {{
            done.length
              ? $t("spotify.eq.measure.move_mic")
              : $t("spotify.eq.measure.first_position")
          }}
        </p>
        <MeterBar :level="level" />
        <Progress v-if="busy" :model-value="progress * 100" />
        <p v-if="busy" class="m-0 text-sm text-muted-foreground">
          {{
            progress < 1
              ? $t("spotify.eq.measure.recording")
              : $t("spotify.eq.measure.analysing")
          }}
        </p>
        <div
          v-if="last"
          class="rounded-md p-3 text-sm"
          :class="last.problem ? 'bg-amber-500/10' : 'bg-primary/10'"
        >
          <p
            class="m-0 font-semibold"
            :class="last.problem ? 'text-amber-400' : 'text-primary'"
          >
            {{
              last.problem
                ? $t(`spotify.eq.measure.problem.${last.problem}`)
                : $t("spotify.eq.measure.good")
            }}
          </p>
          <p class="m-0 mt-1 text-xs text-muted-foreground">
            {{
              $t("spotify.eq.measure.quality", [
                Math.round(last.snrDb),
                last.check.peakDb.toFixed(1),
                last.delayS.toFixed(2),
              ])
            }}
          </p>
        </div>
        <ul v-if="done.length" class="m-0 flex flex-wrap gap-2 p-0">
          <li
            v-for="(a, i) in done"
            :key="i"
            class="flex list-none items-center gap-1 rounded-full bg-white/8 px-2.5 py-0.5 text-xs"
          >
            <Check class="size-3 text-primary" />{{ i + 1 }} ·
            {{ Math.round(a.snrDb) }} dB
          </li>
        </ul>
        <DialogFooter class="gap-2">
          <Button variant="ghost" :disabled="busy" @click="step = 'setup'">{{
            $t("spotify.eq.measure.back")
          }}</Button>
          <Button
            v-if="done.length"
            variant="secondary"
            :disabled="busy"
            @click="finish"
          >
            {{ $t("spotify.eq.measure.finish", [done.length]) }}
          </Button>
          <Button :disabled="busy" @click="measureNext">
            <Spinner v-if="busy" class="size-4" />
            <AudioLines v-else class="size-4" />
            {{
              last?.problem
                ? $t("spotify.eq.measure.again")
                : $t("spotify.eq.measure.measure")
            }}
          </Button>
        </DialogFooter>
      </div>

      <!-- 3. result and correction -->
      <MeasureResult
        v-else-if="measured"
        :measured="measured"
        :current="current"
        @apply="onApply"
      >
        <template #actions>
          <Button variant="ghost" @click="restart">{{
            $t("spotify.eq.measure.measure_again")
          }}</Button>
        </template>
      </MeasureResult>
    </DialogContent>
  </Dialog>
</template>

<script setup lang="ts">
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import { Progress } from "@/components/ui/progress";
import { Spinner } from "@/components/ui/spinner";
import { api } from "@/plugins/api";
import { $t } from "@/plugins/i18n";
import { AudioLines, Check, FileUp, Mic, TriangleAlert } from "@lucide/vue";
import { computed, onBeforeUnmount, ref, watch } from "vue";
import { toast } from "vue-sonner";
import type { EqModel } from "../model";
import { eqCandidates, groupNote } from "../speakers";
import { useEqualizer } from "../useEqualizer";
import {
  applyCalibration,
  normalise,
  parseCalibration,
  powerAverage,
  type Analysis,
  type Calibration,
} from "./analysis";
import MeasureResult from "./MeasureResult.vue";
import MeterBar from "./MeterBar.vue";
import { listMics, micAvailable, openMic, type MicSession } from "./recorder";
import {
  dspOffWhileMeasuring,
  measurePosition,
  planDsp,
  type DspPlan,
} from "./session";

const props = defineProps<{
  initialPlayer?: string | null;
  current: EqModel;
}>();
const emit = defineEmits<{ apply: [model: EqModel, speaker: string] }>();
const open = defineModel<boolean>("open", { required: true });

const { state, saveMeasurement } = useEqualizer();
const candidates = computed(() => eqCandidates(Object.values(api.players)));
const step = ref<"setup" | "measure" | "result">("setup");
const playerId = ref<string>("");
const secure = micAvailable();
const mic = ref<MicSession | null>(null);
const mics = ref<MediaDeviceInfo[]>([]);
const micId = ref("");
const opening = ref(false);
const calibration = ref<Calibration>([]);
const calName = ref("");
const calInput = ref<HTMLInputElement>();
const positions = ref(3);
const dsp = ref<DspPlan | null>(null);
const dspOff = ref(false);
const done = ref<Analysis[]>([]);
const last = ref<Analysis | null>(null);
const busy = ref(false);
const progress = ref(0);
const measured = ref<number[] | null>(null);
const level = ref({ rms: -120, peak: -120 });

const player = computed(() => api.players[playerId.value]);
const note = computed(() => (player.value ? groupNote(player.value) : null));
const stored = computed(() => state.value.measurements[playerId.value]);
const canStart = computed(
  () =>
    secure &&
    !!mic.value &&
    !!player.value &&
    !note.value &&
    (!dsp.value?.unknown.length || dspOff.value),
);

watch(open, (isOpen) => {
  if (!isOpen) {
    void closeMic();
    return;
  }
  step.value = "setup";
  done.value = [];
  last.value = null;
  measured.value = null;
  playerId.value = props.initialPlayer || candidates.value[0]?.player_id || "";
});
watch(
  playerId,
  async (id) => {
    dsp.value = null;
    dspOff.value = false;
    if (!id) return;
    try {
      dsp.value = await planDsp(id);
    } catch {
      dsp.value = null;
    }
  },
  { immediate: true },
);

// ---------- microphone ----------
let raf = 0;
function meter() {
  if (mic.value) level.value = mic.value.level();
  raf = requestAnimationFrame(meter);
}
async function startMic() {
  opening.value = true;
  try {
    await closeMic();
    mic.value = await openMic(micId.value || undefined);
    mics.value = await listMics();
    if (!micId.value)
      micId.value =
        mics.value.find((m) => m.label === mic.value?.label)?.deviceId ?? "";
    meter();
  } catch (err) {
    toast.error(
      $t("spotify.eq.measure.mic_failed", [
        (err as Error)?.message ?? String(err),
      ]),
    );
  } finally {
    opening.value = false;
  }
}
async function closeMic() {
  cancelAnimationFrame(raf);
  const m = mic.value;
  mic.value = null;
  if (m) await m.close();
}
watch(micId, (id, prev) => {
  if (mic.value && prev && id !== prev) void startMic();
});
onBeforeUnmount(() => void closeMic());

async function loadCalibration(e: Event) {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = "";
  if (!file) return;
  const cal = parseCalibration(await file.text());
  if (cal.length < 2) {
    toast.error($t("spotify.eq.measure.calibration_failed"));
    return;
  }
  calibration.value = cal;
  calName.value = file.name;
}

// ---------- measuring ----------
async function measureNext() {
  if (!mic.value || !player.value) return;
  busy.value = true;
  progress.value = 0;
  let restore: (() => Promise<void>) | null = null;
  try {
    if (dspOff.value && dsp.value)
      restore = await dspOffWhileMeasuring(playerId.value, dsp.value.config);
    const a = await measurePosition(
      mic.value,
      playerId.value,
      (p) => (progress.value = p),
    );
    progress.value = 1;
    last.value = a;
    if (!a.problem) done.value = [...done.value, a];
    if (done.value.length >= Number(positions.value)) finish();
  } catch (err) {
    toast.error(
      $t("spotify.eq.measure.failed", [(err as Error)?.message ?? String(err)]),
    );
  } finally {
    // the speaker's own DSP is put back exactly as it was, whatever happened
    if (restore) {
      try {
        await restore();
      } catch {
        toast.error($t("spotify.eq.measure.restore_failed"));
      }
    }
    busy.value = false;
  }
}

function finish() {
  let db = powerAverage(done.value.map((a) => a.response));
  if (calibration.value.length) db = applyCalibration(db, calibration.value);
  // the speaker's DSP was in the sound: take its known response out again
  if (!dspOff.value && dsp.value) db = db.map((v, i) => v - dsp.value!.db[i]);
  measured.value = normalise(db);
  saveMeasurement(playerId.value, {
    date: new Date().toISOString(),
    positions: done.value.length,
    db: measured.value,
  });
  step.value = "result";
}
function showStored() {
  if (!stored.value) return;
  measured.value = stored.value.db;
  step.value = "result";
}
function restart() {
  done.value = [];
  last.value = null;
  step.value = mic.value ? "measure" : "setup";
}
function onApply(model: EqModel) {
  emit("apply", model, player.value?.name ?? "");
  open.value = false;
}
</script>
