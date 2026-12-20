<template>
  <div
    class="@container rounded-md border px-3 py-2 transition-colors"
    :class="selected ? 'border-primary/60 bg-muted/50' : 'border-border'"
    @click="$emit('select')"
  >
    <div class="flex flex-wrap items-center gap-2">
      <span
        class="flex size-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold"
        :class="
          band.enabled
            ? 'bg-primary text-primary-foreground'
            : 'bg-muted text-muted-foreground'
        "
      >
        {{ index + 1 }}
      </span>
      <Switch
        :model-value="band.enabled"
        :aria-label="$t('equalizer.band_enabled')"
        @update:model-value="patch({ enabled: $event })"
      />
      <NativeSelect
        :model-value="band.type"
        class="h-8 w-44 py-0 text-sm leading-8"
        :aria-label="$t('equalizer.type')"
        @update:model-value="setType(String($event) as EqBandType)"
      >
        <NativeSelectOption v-for="t in types" :key="t" :value="t">
          {{ $t(`equalizer.types.${t}`) }}
        </NativeSelectOption>
      </NativeSelect>
      <label class="flex items-center gap-1 text-xs text-muted-foreground">
        <Input
          :model-value="round(band.freq, 1)"
          type="number"
          min="10"
          max="22000"
          step="1"
          class="h-8 w-24 text-sm"
          :aria-label="$t('equalizer.freq')"
          @change="setNumber('freq', $event, 10, 22000)"
        />
        Hz
      </label>
      <label
        v-if="typeHasGain(band.type)"
        class="flex items-center gap-1 text-xs text-muted-foreground"
      >
        <Input
          :model-value="round(band.gain, 1)"
          type="number"
          min="-30"
          max="30"
          step="0.1"
          class="h-8 w-20 text-sm"
          :aria-label="$t('equalizer.gain')"
          @change="setNumber('gain', $event, -30, 30)"
        />
        dB
      </label>
      <label
        v-if="!usesSlopeOnly"
        class="flex items-center gap-1 text-xs text-muted-foreground"
      >
        Q
        <Input
          :model-value="round(band.q, 3)"
          type="number"
          min="0.1"
          max="30"
          step="0.01"
          class="h-8 w-20 text-sm"
          :aria-label="$t('equalizer.q')"
          @change="setNumber('q', $event, 0.05, 30)"
        />
      </label>
      <NativeSelect
        v-if="typeHasSlope(band.type)"
        :model-value="slopeValue"
        class="h-8 w-40 py-0 text-sm leading-8"
        :aria-label="$t('equalizer.slope')"
        @update:model-value="setSlope(String($event))"
      >
        <NativeSelectOption v-for="s in SLOPES" :key="s" :value="String(s)">
          {{ $t("equalizer.per_octave", [s]) }}
        </NativeSelectOption>
        <NativeSelectOption
          v-for="s in LR_SLOPES"
          :key="`lr${s}`"
          :value="`lr${s}`"
        >
          LR {{ $t("equalizer.per_octave", [s]) }}
        </NativeSelectOption>
      </NativeSelect>
      <NativeSelect
        v-if="showEars"
        :model-value="band.channel ?? 'all'"
        class="h-8 w-28 text-sm"
        :aria-label="$t('equalizer.channel')"
        @update:model-value="setEar(String($event))"
      >
        <NativeSelectOption value="all">{{
          $t("equalizer.ear.all")
        }}</NativeSelectOption>
        <NativeSelectOption value="L">{{
          $t("equalizer.ear.L")
        }}</NativeSelectOption>
        <NativeSelectOption value="R">{{
          $t("equalizer.ear.R")
        }}</NativeSelectOption>
      </NativeSelect>
      <Button
        variant="ghost"
        size="icon-sm"
        class="ml-auto"
        :aria-label="$t('equalizer.remove_band')"
        @click.stop="$emit('remove')"
      >
        <Trash2 class="size-4" />
      </Button>
    </div>
    <!-- sliders for the selected band -->
    <div v-if="selected" class="mt-3 grid gap-3 @lg:grid-cols-3" @click.stop>
      <div>
        <div class="mb-1 text-xs text-muted-foreground">
          {{ $t("equalizer.freq") }} · {{ formatFreq(band.freq) }}
        </div>
        <Slider
          :model-value="[freqToSlider(band.freq)]"
          :min="0"
          :max="1000"
          :step="1"
          :thumb-label="$t('equalizer.freq')"
          @update:model-value="(v) => v && slide({ freq: sliderToFreq(v[0]) })"
        />
      </div>
      <div v-if="typeHasGain(band.type)">
        <div class="mb-1 text-xs text-muted-foreground">
          {{ $t("equalizer.gain") }} · {{ num(band.gain, 1, true) }} dB
        </div>
        <Slider
          :model-value="[band.gain]"
          :min="-15"
          :max="15"
          :step="0.1"
          :thumb-label="$t('equalizer.gain')"
          @update:model-value="(v) => v && slide({ gain: v[0] })"
        />
      </div>
      <div v-if="!usesSlopeOnly">
        <div class="mb-1 text-xs text-muted-foreground">
          {{ $t("equalizer.q") }} · {{ num(band.q, 2) }}
        </div>
        <Slider
          :model-value="[qToSlider(band.q)]"
          :min="0"
          :max="1000"
          :step="1"
          :thumb-label="$t('equalizer.q')"
          @update:model-value="(v) => v && slide({ q: sliderToQ(v[0]) })"
        />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Trash2 } from "@lucide/vue";
import { computed } from "vue";
import { LR_SLOPES, SLOPES } from "./biquad";
import { formatFreq, num } from "./format";
import {
  typeHasGain,
  typeHasSlope,
  type EqBand,
  type EqBandType,
  type EqEar,
} from "./model";

const props = defineProps<{
  band: EqBand;
  index: number;
  selected: boolean;
  types: EqBandType[];
  showEars: boolean;
}>();
const emit = defineEmits<{
  select: [];
  remove: [];
  /** a change that is its own undo step */
  change: [patch: Partial<EqBand>];
  /** a slider move: one undo step per gesture */
  slide: [patch: Partial<EqBand>];
}>();

const F_LO = 20;
const F_HI = 20000;
const Q_LO = 0.1;
const Q_HI = 20;
const SLIDER_MAX = 1000;

const round = (v: number, d: number) => Math.round(v * 10 ** d) / 10 ** d;
const freqToSlider = (f: number) =>
  (Math.log(f / F_LO) / Math.log(F_HI / F_LO)) * SLIDER_MAX;
const sliderToFreq = (v: number) =>
  round(F_LO * Math.pow(F_HI / F_LO, v / SLIDER_MAX), 1);
const qToSlider = (q: number) =>
  (Math.log(q / Q_LO) / Math.log(Q_HI / Q_LO)) * SLIDER_MAX;
const sliderToQ = (v: number) =>
  round(Q_LO * Math.pow(Q_HI / Q_LO, v / SLIDER_MAX), 3);

// a steep or Linkwitz-Riley cut sets its own Qs
const usesSlopeOnly = computed(
  () =>
    typeHasSlope(props.band.type) &&
    (!!props.band.lr || (props.band.slope ?? 12) > 12),
);
const slopeValue = computed(() =>
  props.band.lr
    ? `lr${props.band.slope ?? 12}`
    : String(props.band.slope ?? 12),
);

const patch = (p: Partial<EqBand>) => emit("change", p);
const slide = (p: Partial<EqBand>) => emit("slide", p);

function setNumber(
  key: "freq" | "gain" | "q",
  e: Event,
  lo: number,
  hi: number,
) {
  const v = Number((e.target as HTMLInputElement).value);
  if (!Number.isFinite(v)) return;
  patch({ [key]: Math.max(lo, Math.min(hi, v)) });
}
function setType(type: EqBandType) {
  const p: Partial<EqBand> = { type };
  if (!typeHasSlope(type)) {
    p.slope = undefined;
    p.lr = undefined;
  }
  if (!typeHasGain(type)) p.gain = 0;
  patch(p);
}
function setSlope(v: string) {
  const lr = v.startsWith("lr");
  const slope = Number(v.replace("lr", "")) || 12;
  patch({ lr: lr || undefined, slope: lr || slope > 12 ? slope : undefined });
}
function setEar(v: string) {
  patch({ channel: v === "L" || v === "R" ? (v as EqEar) : undefined });
}
</script>
