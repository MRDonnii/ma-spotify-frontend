<template>
  <div class="flex min-w-0 flex-col gap-4">
    <MicTrouble v-if="flow.noMic" :problem="flow.noMic" />

    <ol class="m-0 flex list-decimal flex-col gap-1.5 pl-5 text-sm">
      <li>{{ $t("equalizer.levels.rule_device") }}</li>
      <li>{{ $t("equalizer.levels.rule_volume") }}</li>
      <li>{{ $t("equalizer.levels.rule_place") }}</li>
    </ol>

    <div class="flex flex-wrap items-end gap-2">
      <label
        v-if="flow.mics.length"
        class="flex min-w-48 flex-1 flex-col gap-1 text-sm"
      >
        {{ $t("equalizer.measure.mic") }}
        <NativeSelect v-model="flow.micId" class="h-9 text-sm">
          <NativeSelectOption
            v-for="(m, i) in flow.mics"
            :key="m.deviceId"
            :value="m.deviceId"
            >{{
              m.label || `${$t("equalizer.measure.mic")} ${i + 1}`
            }}</NativeSelectOption
          >
        </NativeSelect>
      </label>
      <Button
        class="max-sm:w-full"
        :variant="flow.mic ? 'secondary' : 'default'"
        :disabled="!!flow.noMic || flow.opening"
        @click="flow.start()"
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
    <MeterBar v-if="flow.mic" :level="flow.level" idle />

    <!-- what makes the numbers say nothing is stopped here, not explained afterwards -->
    <p
      v-if="flow.under?.processing === 'processed'"
      class="m-0 rounded-md bg-amber-500/10 p-3 text-sm"
      role="alert"
    >
      {{ $t("equalizer.levels.mic_processed") }}
    </p>
    <div
      v-else-if="flow.conflict.length"
      class="flex flex-col items-start gap-3 rounded-md bg-amber-500/10 p-3 text-sm"
      role="alert"
    >
      <p class="m-0">
        {{
          $t(`equalizer.levels.conflict_${flow.conflict[0]}`, [
            state.round?.device || $t("equalizer.measure.computer"),
            state.round?.mic ?? "",
          ])
        }}
      </p>
      <Button variant="secondary" @click="flow.startOver()">{{
        $t("equalizer.levels.start_over")
      }}</Button>
    </div>
    <p
      v-else-if="flow.under?.processing === 'unknown'"
      class="m-0 text-xs text-muted-foreground"
    >
      {{ $t("equalizer.levels.mic_unknown") }}
    </p>

    <div class="flex flex-col gap-2 rounded-md border p-3">
      <div class="flex items-center justify-between gap-3 text-sm">
        <span id="level-volume" class="font-semibold">{{
          $t("equalizer.levels.volume")
        }}</span>
        <span class="text-lg font-bold tabular-nums">{{ flow.volume }}</span>
      </div>
      <Slider
        v-if="!flow.begun"
        :model-value="[flow.volume]"
        :min="VOLUME.min"
        :max="VOLUME.max"
        :step="VOLUME.step"
        :thumb-label="$t('equalizer.levels.volume')"
        @update:model-value="(v) => v && (flow.volume = v[0])"
      />
      <p class="m-0 text-xs text-muted-foreground">
        {{
          flow.begun
            ? $t("equalizer.levels.volume_fixed", [flow.volume])
            : $t("equalizer.levels.volume_help")
        }}
      </p>
      <Button
        v-if="flow.begun && !flow.conflict.length"
        class="self-start"
        variant="ghost"
        size="sm"
        @click="flow.startOver()"
        >{{ $t("equalizer.levels.start_over") }}</Button
      >
    </div>
    <DialogFooter>
      <Button
        class="eq-big"
        :disabled="!flow.canGoOn"
        @click="flow.step = 'rooms'"
        >{{ $t("equalizer.levels.choose_room") }}</Button
      >
    </DialogFooter>
  </div>
</template>

<script setup lang="ts">
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import { Slider } from "@/components/ui/slider";
import { $t } from "@/plugins/i18n";
import { Mic } from "@lucide/vue";
import MeterBar from "../measure/MeterBar.vue";
import MicTrouble from "../measure/MicTrouble.vue";
import { VOLUME, type LevelCheckFlow } from "./useLevelCheck";
import { useLevels } from "./useLevels";

const flow = defineModel<LevelCheckFlow>("flow", { required: true });
const { state } = useLevels();
</script>
