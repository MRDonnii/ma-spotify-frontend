<template>
  <div class="grid gap-4 lg:grid-cols-2">
    <!-- speaker placement: distance -> delay, polarity, and loudness -->
    <section class="flex flex-col gap-3 rounded-lg bg-white/4 p-4">
      <h3 class="m-0 text-base font-bold">{{ $t("spotify.eq.placement") }}</h3>
      <p class="m-0 text-xs text-muted-foreground">
        {{ $t("spotify.eq.placement_help") }}
      </p>
      <div class="grid grid-cols-2 gap-3">
        <label
          v-for="ear in EARS"
          :key="ear"
          class="flex flex-col gap-1 text-sm"
        >
          {{ $t("spotify.eq.distance", [$t(`spotify.eq.ear.${ear}`)]) }}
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
            ? $t("spotify.eq.delay_result", [
                $t(`spotify.eq.ear.${delay.channel}`),
                delay.ms.toFixed(2),
              ])
            : $t("spotify.eq.delay_none")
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
          {{ $t("spotify.eq.invert", [$t(`spotify.eq.ear.${ear}`)]) }}
        </label>
      </div>
      <!-- the user's own FIR (WAV from REW, rePhase, DRC …) on top of the EQ -->
      <div class="flex flex-col gap-2 rounded-md border border-white/8 p-3">
        <div class="flex flex-wrap items-center gap-2 text-sm">
          <span class="font-semibold">{{ $t("spotify.eq.user_fir") }}</span>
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
            {{ $t("spotify.eq.graphic_remove") }}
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
            {{ $t("spotify.eq.user_fir_choose") }}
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
          {{ $t("spotify.eq.user_fir_help") }}
        </p>
        <div v-if="model.fir">
          <div class="mb-1 text-xs text-muted-foreground">
            {{ $t("spotify.eq.gain") }} · {{ model.fir.gain.toFixed(1) }} dB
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
          <span>{{ $t("spotify.eq.loudness") }}</span>
          <span class="text-muted-foreground">
            {{ model.loudness ? `${model.loudness} dB` : $t("spotify.eq.off") }}
          </span>
        </div>
        <Slider
          :model-value="[model.loudness ?? 0]"
          :min="0"
          :max="10"
          :step="0.5"
          :thumb-label="$t('spotify.eq.loudness')"
          @update:model-value="
            (v) => v && patch({ loudness: v[0] || undefined })
          "
        />
        <p class="m-0 mt-1 text-xs text-muted-foreground">
          {{ $t("spotify.eq.loudness_help") }}
        </p>
      </div>
    </section>

    <!-- MA's own effects next to the EQ -->
    <section class="flex flex-col gap-3 rounded-lg bg-white/4 p-4">
      <div class="flex items-center gap-2">
        <h3 class="m-0 text-base font-bold">{{ $t("spotify.eq.effects") }}</h3>
        <Switch
          class="ml-auto"
          :model-value="effects.manage"
          :aria-label="$t('spotify.eq.effects_manage')"
          @update:model-value="patchEffects({ manage: $event })"
        />
      </div>
      <p class="m-0 text-xs text-muted-foreground">
        {{ $t("spotify.eq.effects_help") }}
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
          {{ $t("spotify.eq.crossfeed") }}
        </label>
        <div v-if="effects.crossfeed.enabled" class="grid grid-cols-2 gap-3">
          <div v-for="key in CROSSFEED_KEYS" :key="key">
            <div class="mb-1 text-xs text-muted-foreground">
              {{ $t(`spotify.eq.crossfeed_${key}`) }} ·
              {{ effects.crossfeed[key].toFixed(2) }}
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
            <span>{{ $t("spotify.eq.balance") }}</span>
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
            <span>{{ $t("spotify.eq.width") }}</span>
            <span class="text-muted-foreground">
              {{
                effects.width === 0
                  ? $t("spotify.eq.mono")
                  : effects.width.toFixed(2)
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
        <label class="flex items-center gap-2 text-sm">
          {{ $t("spotify.eq.dynamics") }}
          <NativeSelect
            :model-value="effects.dynamics"
            class="h-8 w-52 text-sm"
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
              {{ $t(`spotify.eq.dynamics_${mode}`) }}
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
  if (!b) return $t("spotify.eq.centre");
  return `${Math.abs(b)} % ${$t(b < 0 ? "spotify.eq.ear.L" : "spotify.eq.ear.R").toLowerCase()}`;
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
    toast.success($t("spotify.eq.user_fir_added", [name]));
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
