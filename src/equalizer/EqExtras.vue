<template>
  <div class="grid gap-4 lg:grid-cols-2">
    <!-- speaker placement: distance -> delay, polarity, and loudness -->
    <section class="flex flex-col gap-3 rounded-lg border bg-card p-4">
      <h3 class="m-0 text-base font-bold">{{ $t("equalizer.placement") }}</h3>
      <p class="m-0 text-xs text-muted-foreground">
        {{ $t("equalizer.placement_help") }}
      </p>
      <div class="grid grid-cols-2 gap-3">
        <label
          v-for="ear in EARS"
          :key="ear"
          class="flex flex-col gap-1 text-sm"
        >
          {{ $t("equalizer.distance", [$t(`equalizer.ear.${ear}`)]) }}
          <div class="flex items-center gap-1">
            <Input
              :model-value="speakers[ear === 'L' ? 'distL' : 'distR']"
              type="number"
              min="0"
              max="2000"
              step="1"
              class="h-8"
              @change="setSpeaker(ear === 'L' ? 'distL' : 'distR', $event)"
            />
            <span class="text-xs text-muted-foreground">cm</span>
          </div>
        </label>
      </div>
      <p
        class="m-0 text-xs"
        :class="delay.ms ? 'text-primary' : 'text-muted-foreground'"
      >
        {{
          delay.ms
            ? $t("equalizer.delay_result", [
                $t(`equalizer.ear.${delay.channel}`),
                num(delay.ms, 2),
              ])
            : $t("equalizer.delay_none")
        }}
      </p>
      <div class="flex flex-wrap gap-4">
        <label
          v-for="ear in EARS"
          :key="`inv${ear}`"
          class="flex items-center gap-2 text-sm"
        >
          <Switch
            :model-value="speakers[ear === 'L' ? 'invertL' : 'invertR']"
            @update:model-value="
              patchSpeakers({ [ear === 'L' ? 'invertL' : 'invertR']: $event })
            "
          />
          {{ $t("equalizer.invert", [$t(`equalizer.ear.${ear}`)]) }}
        </label>
      </div>
      <!-- the user's own FIR (WAV from REW, rePhase, DRC …) on top of the EQ -->
      <div class="flex flex-col gap-2 rounded-md border p-3">
        <div class="flex flex-wrap items-center gap-2 text-sm">
          <span class="font-semibold">{{ $t("equalizer.user_fir") }}</span>
          <span
            v-if="model.fir"
            class="min-w-0 flex-1 truncate text-muted-foreground"
          >
            {{ model.fir.name }}
          </span>
          <Button
            v-if="model.fir"
            variant="ghost"
            size="sm"
            @click="patch({ fir: undefined })"
          >
            <Trash2 class="size-4" />
            {{ $t("equalizer.graphic_remove") }}
          </Button>
          <Button
            v-else
            variant="secondary"
            size="sm"
            :disabled="uploading"
            @click="firInput?.click()"
          >
            <Spinner v-if="uploading" class="size-4" />
            <FileUp v-else class="size-4" />
            {{ $t("equalizer.user_fir_choose") }}
          </Button>
          <input
            ref="firInput"
            type="file"
            class="hidden"
            :accept="IR_FILE_ACCEPT"
            @change="uploadFir"
          />
        </div>
        <p class="m-0 text-xs text-muted-foreground">
          {{ $t("equalizer.user_fir_help") }}
        </p>
        <div v-if="model.fir">
          <div class="mb-1 text-xs text-muted-foreground">
            {{ $t("equalizer.gain") }} · {{ num(model.fir.gain, 1, true) }} dB
          </div>
          <Slider
            :model-value="[model.fir.gain]"
            :min="-24"
            :max="6"
            :step="0.5"
            @update:model-value="
              (v) =>
                v && model.fir && patch({ fir: { ...model.fir, gain: v[0] } })
            "
          />
        </div>
      </div>
      <div>
        <div class="mb-1 flex justify-between text-sm">
          <span>{{ $t("equalizer.loudness") }}</span>
          <span class="text-muted-foreground">
            {{
              model.loudness
                ? `${num(model.loudness, 1)} dB`
                : $t("equalizer.off")
            }}
          </span>
        </div>
        <Slider
          :model-value="[model.loudness ?? 0]"
          :min="0"
          :max="10"
          :step="0.5"
          :thumb-label="$t('equalizer.loudness')"
          @update:model-value="
            (v) => v && patch({ loudness: v[0] || undefined })
          "
        />
        <p class="m-0 mt-1 text-xs text-muted-foreground">
          {{ $t("equalizer.loudness_help") }}
        </p>
      </div>
    </section>

    <!-- MA's own effects next to the EQ -->
    <section class="flex flex-col gap-3 rounded-lg border bg-card p-4">
      <div class="flex items-center gap-2">
        <h3 class="m-0 text-base font-bold">{{ $t("equalizer.effects") }}</h3>
        <Switch
          class="ml-auto"
          :model-value="effects.manage"
          :aria-label="$t('equalizer.effects_manage')"
          @update:model-value="patchEffects({ manage: $event })"
        />
      </div>
      <p class="m-0 text-xs text-muted-foreground">
        {{ $t("equalizer.effects_help") }}
      </p>
      <fieldset
        :disabled="!effects.manage"
        class="m-0 flex flex-col gap-3 border-0 p-0"
        :class="{ 'opacity-50': !effects.manage }"
      >
        <label class="flex items-center gap-2 text-sm">
          <Switch
            :model-value="effects.crossfeed.enabled"
            :disabled="!effects.manage"
            @update:model-value="
              patchEffects({
                crossfeed: { ...effects.crossfeed, enabled: $event },
              })
            "
          />
          {{ $t("equalizer.crossfeed") }}
        </label>
        <div v-if="effects.crossfeed.enabled" class="grid grid-cols-2 gap-3">
          <div v-for="key in CROSSFEED_KEYS" :key="key">
            <div class="mb-1 text-xs text-muted-foreground">
              {{ $t(`equalizer.crossfeed_${key}`) }} ·
              {{ num(effects.crossfeed[key], 2) }}
            </div>
            <Slider
              :model-value="[effects.crossfeed[key]]"
              :min="0"
              :max="1"
              :step="0.05"
              :disabled="!effects.manage"
              @update:model-value="
                (v) =>
                  v &&
                  patchEffects({
                    crossfeed: { ...effects.crossfeed, [key]: v[0] },
                  })
              "
            />
          </div>
        </div>
        <div>
          <div class="mb-1 flex justify-between text-sm">
            <span>{{ $t("equalizer.balance") }}</span>
            <span class="text-muted-foreground">{{ balanceText }}</span>
          </div>
          <Slider
            :model-value="[effects.balance]"
            :min="-100"
            :max="100"
            :step="1"
            :disabled="!effects.manage"
            @update:model-value="(v) => v && patchEffects({ balance: v[0] })"
          />
        </div>
        <div>
          <div class="mb-1 flex justify-between text-sm">
            <span>{{ $t("equalizer.width") }}</span>
            <span class="text-muted-foreground">
              {{
                effects.width === 0
                  ? $t("equalizer.mono")
                  : num(effects.width, 2)
              }}
            </span>
          </div>
          <Slider
            :model-value="[effects.width]"
            :min="0"
            :max="2"
            :step="0.05"
            :disabled="!effects.manage"
            @update:model-value="(v) => v && patchEffects({ width: v[0] })"
          />
        </div>
        <label class="flex flex-wrap items-center gap-2 text-sm">
          {{ $t("equalizer.dynamics") }}
          <NativeSelect
            :model-value="effects.dynamics"
            class="h-8 w-64 text-sm"
            :disabled="!effects.manage"
            @update:model-value="
              patchEffects({ dynamics: String($event) as EqDynamicsMode })
            "
          >
            <NativeSelectOption
              v-for="mode in DYNAMICS"
              :key="mode"
              :value="mode"
            >
              {{ $t(`equalizer.dynamics_${mode}`) }}
            </NativeSelectOption>
          </NativeSelect>
        </label>
      </fieldset>
    </section>
  </div>
</template>

<script setup lang="ts">
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import {
  IR_FILE_ACCEPT,
  MAX_IR_BYTES,
  readFileAsBase64,
} from "@/helpers/dspIR";
import { api } from "@/plugins/api";
import { FileUp, Trash2 } from "@lucide/vue";
import { toast } from "vue-sonner";
import { USER_FIR_PREFIX } from "./maDsp";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { $t } from "@/plugins/i18n";
import { computed, ref } from "vue";
import { speakerDelay } from "./fir";
import { num } from "./format";
import {
  DEFAULT_EFFECTS,
  DEFAULT_SPEAKERS,
  type EqDynamicsMode,
  type EqEar,
  type EqEffects,
  type EqModel,
  type EqSpeakers,
} from "./model";

const model = defineModel<EqModel>({ required: true });

const EARS: EqEar[] = ["L", "R"];
const CROSSFEED_KEYS = ["strength", "soundstage"] as const;
const DYNAMICS: EqDynamicsMode[] = ["off", "limiter", "compressor", "night"];

const speakers = computed<EqSpeakers>(() => ({
  ...DEFAULT_SPEAKERS,
  ...model.value.speakers,
}));
const effects = computed<EqEffects>(() => ({
  ...DEFAULT_EFFECTS,
  ...model.value.effects,
}));
const delay = computed(() =>
  speakerDelay(speakers.value.distL, speakers.value.distR),
);
const balanceText = computed(() => {
  const b = Math.round(effects.value.balance);
  if (!b) return $t("equalizer.centre");
  return `${Math.abs(b)} % ${$t(b < 0 ? "equalizer.ear.L" : "equalizer.ear.R").toLowerCase()}`;
});

const patch = (p: Partial<EqModel>) => {
  model.value = { ...model.value, ...p };
};
const patchSpeakers = (p: Partial<EqSpeakers>) => {
  const next = { ...speakers.value, ...p };
  const any = next.distL || next.distR || next.invertL || next.invertR;
  patch({ speakers: any ? next : undefined });
};
const patchEffects = (p: Partial<EqEffects>) =>
  patch({ effects: { ...effects.value, ...p } });
const firInput = ref<HTMLInputElement>();
const uploading = ref(false);
/** Puts the chosen WAV in MA's IR library as "Equalizer-FIR: <file>". */
async function uploadFir(e: Event) {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = "";
  if (!file) return;
  if (file.size > MAX_IR_BYTES) {
    toast.error(
      $t("settings.dsp.convolution.too_large", [
        Math.round(MAX_IR_BYTES / 1024 / 1024),
      ]),
    );
    return;
  }
  uploading.value = true;
  try {
    const name = file.name.replace(/\.[^.]+$/, "");
    const ir = await api.uploadDSPIR(
      `${USER_FIR_PREFIX}${name}`,
      await readFileAsBase64(file),
    );
    patch({ fir: { irId: ir.ir_id, name, gain: 0 } });
    toast.success($t("equalizer.user_fir_added", [name]));
  } catch (err) {
    toast.error(
      (err as Error)?.message ?? $t("settings.dsp.convolution.upload_failed"),
    );
  } finally {
    uploading.value = false;
  }
}
function setSpeaker(key: "distL" | "distR", e: Event) {
  const v = Math.max(
    0,
    Math.min(2000, Number((e.target as HTMLInputElement).value) || 0),
  );
  patchSpeakers({ [key]: v });
}
</script>
