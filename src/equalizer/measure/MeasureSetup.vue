<template>
  <div class="flex min-w-0 flex-col gap-4">
    <p v-if="!checking" class="m-0 rounded-md bg-muted/50 p-3 text-sm">
      {{ freshText }}
    </p>
    <MicTrouble v-if="flow.blocked" :problem="flow.blocked" />
    <p
      v-if="flow.note"
      class="m-0 flex gap-1.5 text-sm text-amber-600 dark:text-amber-400"
    >
      <TriangleAlert class="mt-0.5 size-4 shrink-0" />{{
        $t(`equalizer.measure.group_${flow.note}`)
      }}
    </p>
    <div class="flex flex-wrap items-end gap-2">
      <label class="flex min-w-48 flex-1 flex-col gap-1 text-sm">
        {{ $t("equalizer.measure.mic") }}
        <NativeSelect
          v-model="flow.micId"
          class="h-9 text-sm"
          :disabled="!flow.mics.length || flow.opening"
        >
          <NativeSelectOption v-if="!flow.mics.length" value="">
            {{ $t("equalizer.measure.mic_none") }}
          </NativeSelectOption>
          <NativeSelectOption
            v-for="(m, i) in flow.mics"
            :key="m.deviceId"
            :value="m.deviceId"
          >
            {{ m.label || `${$t("equalizer.measure.mic")} ${i + 1}` }}
          </NativeSelectOption>
        </NativeSelect>
      </label>
      <Button
        :variant="flow.mic ? 'secondary' : 'default'"
        :disabled="!!flow.blocked || flow.opening"
        @click="flow.startMic()"
      >
        <Mic class="size-4" />
        {{
          flow.mic
            ? $t("equalizer.measure.mic_ready")
            : $t("equalizer.measure.mic_allow")
        }}
      </Button>
    </div>
    <MicTrouble
      v-if="flow.micFailed"
      :problem="flow.micFailed.problem"
      :detail="flow.micFailed.detail"
    />
    <p
      v-for="w in micWarnings"
      :key="w"
      class="m-0 flex gap-1.5 text-sm text-amber-600 dark:text-amber-400"
    >
      <TriangleAlert class="mt-0.5 size-4 shrink-0" />{{
        $t(`equalizer.measure.${w}`)
      }}
    </p>
    <MeterBar v-if="flow.mic" :level="flow.level" idle />

    <SpeakerVolume :player-id="playerId" />
    <div class="flex flex-col gap-1.5">
      <p id="eq-positions" class="m-0 text-sm">
        {{ $t("equalizer.measure.positions_question") }}
      </p>
      <div
        role="radiogroup"
        aria-labelledby="eq-positions"
        class="grid grid-cols-6 gap-1.5"
      >
        <Button
          v-for="n in POSITION_CHOICES"
          :key="n"
          role="radio"
          :aria-checked="flow.positions === n"
          :variant="flow.positions === n ? 'default' : 'secondary'"
          class="min-w-0 px-0 tabular-nums"
          @click="flow.positions = n"
        >
          {{ n }}
        </Button>
      </div>
      <p class="m-0 text-xs text-muted-foreground" aria-live="polite">
        {{ $t(`equalizer.measure.positions_hint.${flow.positions}`) }}
        {{ duration }}
      </p>
    </div>

    <div v-if="!checking" class="flex flex-col gap-1">
      <label class="flex flex-col gap-1 text-sm">
        {{ $t("equalizer.measure.range") }}
        <NativeSelect v-model="flow.range" class="h-9 text-sm">
          <NativeSelectOption v-for="r in RANGES" :key="r" :value="r">
            {{ $t(`equalizer.measure.range_${r}`) }}
          </NativeSelectOption>
        </NativeSelect>
      </label>
      <p class="m-0 text-xs text-muted-foreground">
        {{ $t(`equalizer.measure.range_why_${trust}`) }}
      </p>
    </div>
    <Collapsible v-model:open="more" class="rounded-md border">
      <CollapsibleTrigger
        class="flex w-full items-center gap-2 px-3 py-2 text-left text-sm"
      >
        <span class="min-w-0 flex-1 truncate">
          {{ $t("equalizer.measure.more") }}
          <span class="text-muted-foreground">· {{ summary }}</span>
        </span>
        <ChevronDown
          class="size-4 shrink-0 transition-transform"
          :class="{ 'rotate-180': more }"
        />
      </CollapsibleTrigger>
      <CollapsibleContent>
        <div class="flex flex-col gap-3 px-3 pb-3">
          <div>
            <label class="flex flex-col gap-1 text-sm">
              {{ $t("equalizer.measure.device") }}
              <Input v-model="flow.device" maxlength="40" class="h-9 text-sm" />
            </label>
          </div>
          <div>
            <Button variant="outline" size="sm" @click="fileInput?.click()">
              <FileUp class="size-4" />
              <span class="max-w-60 truncate">{{
                flow.calibrationName || $t("equalizer.measure.calibration")
              }}</span>
            </Button>
            <input
              ref="fileInput"
              type="file"
              class="hidden"
              accept=".txt,.cal,.frd,text/plain"
              @change="chooseFile"
            />
          </div>
          <p class="m-0 text-xs text-muted-foreground">
            {{ $t("equalizer.measure.mic_help") }}
          </p>
        </div>
      </CollapsibleContent>
    </Collapsible>

    <ul class="m-0 list-disc pl-5 text-xs text-muted-foreground">
      <li>{{ $t("equalizer.measure.warn_music") }}</li>
      <li>{{ $t("equalizer.measure.warn_volume") }}</li>
      <li>{{ $t("equalizer.measure.warn_quiet") }}</li>
    </ul>
    <EqHelp :topics="['hold', 'noise']" />
    <DialogFooter>
      <Button class="eq-big" :disabled="!flow.canStart" @click="flow.begin()">
        {{ $t("equalizer.measure.start") }}
      </Button>
    </DialogFooter>
  </div>
</template>

<script setup lang="ts">
import { Button } from "@/components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import { $t } from "@/plugins/i18n";
import { ChevronDown, FileUp, Mic, TriangleAlert } from "@lucide/vue";
import { computed, ref } from "vue";
import EqHelp from "../EqHelp.vue";
import { hasEq } from "../hasEq";
import { FIT_RANGES, type FitRange } from "./autofit";
import MicTrouble from "./MicTrouble.vue";
import MeterBar from "./MeterBar.vue";
import { measuringSeconds, POSITION_CHOICES } from "./positions";
import SpeakerVolume from "./SpeakerVolume.vue";
import type { MeasureFlow } from "./useMeasureFlow";

const props = defineProps<{
  playerId: string;
  checking: boolean;
  /** number of the version the speaker plays now */
  activeVersion?: number;
}>();
const flow = defineModel<MeasureFlow>("flow", { required: true });

const more = ref(false);
const micWarnings = computed(() =>
  (["headset", "processed"] as const).filter((w) => flow.value.mic?.[w]),
);
const fileInput = ref<HTMLInputElement>();
const RANGES = Object.keys(FIT_RANGES) as FitRange[];
const trust = computed(() =>
  flow.value.calibrationName
    ? "calibrated"
    : flow.value.profiled
      ? "profile"
      : "phone",
);
const duration = computed(() => {
  const seconds = measuringSeconds(
    Number(flow.value.positions),
    flow.value.wakeNeed === "required",
  );
  const minutes = Math.round(seconds / 60);
  return seconds < 60
    ? $t("equalizer.measure.duration_short")
    : minutes < 2
      ? $t("equalizer.measure.duration_minute")
      : $t("equalizer.measure.duration", [minutes]);
});
/** that nothing from before comes along, and where it is kept */
const freshText = computed(() =>
  props.activeVersion
    ? $t("equalizer.measure.fresh_version", [props.activeVersion])
    : flow.value.dsp && hasEq(flow.value.dsp.config)
      ? $t("equalizer.measure.fresh_kept")
      : $t("equalizer.measure.fresh"),
);
const summary = computed(() =>
  [
    flow.value.device,
    flow.value.calibrationName || $t("equalizer.measure.no_calibration"),
  ]
    .filter(Boolean)
    .join(" · "),
);
function chooseFile(e: Event) {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = "";
  if (file) void flow.value.loadCalibration(file);
}
</script>
