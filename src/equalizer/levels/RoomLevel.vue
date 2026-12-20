<template>
  <div
    v-if="state !== 'none'"
    class="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border bg-card px-3 py-2"
  >
    <Scale class="size-4 shrink-0 text-primary" />
    <p class="m-0 min-w-48 flex-1 text-sm">
      {{
        state === "on"
          ? $t("equalizer.levels.room_on", [decibel(turnedDown)])
          : state === "dsp_off"
            ? $t("equalizer.levels.dsp_off")
            : $t("equalizer.levels.by_hand")
      }}
      <RouterLink to="/equalizer" class="text-foreground underline">{{
        $t("equalizer.levels.see_all")
      }}</RouterLink>
    </p>
    <Button
      variant="secondary"
      size="sm"
      :disabled="disabled || busy"
      @click="takeOff"
    >
      <Spinner v-if="busy" class="size-4" />
      {{
        state === "changed"
          ? $t("equalizer.levels.forget")
          : $t("equalizer.levels.take_off")
      }}
    </Button>
  </div>
</template>

<script setup lang="ts">
// On a room's page: what its speaker is turned down by to match the others. Claude AI.
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import type { DSPConfig } from "@/plugins/api/interfaces";
import { $t } from "@/plugins/i18n";
import { Scale } from "@lucide/vue";
import { computed, ref } from "vue";
import { toast } from "vue-sonner";
import { decibel } from "./format";
import { levelState, present } from "./gain";
import { useLevels } from "./useLevels";

const props = defineProps<{
  playerId: string;
  /** what the speaker has now */
  config?: DSPConfig;
  disabled: boolean;
}>();
const emit = defineEmits<{ changed: [] }>();

const level = useLevels();
const busy = ref(false);
const applied = computed(() => level.state.value.applied[props.playerId]);
const state = computed(() =>
  props.config ? levelState(props.config, applied.value) : "none",
);
const turnedDown = computed(() =>
  props.config ? (present(props.config, applied.value)?.db ?? 0) : 0,
);
async function takeOff() {
  busy.value = true;
  try {
    const failed = await level.setLevels({ [props.playerId]: 0 });
    if (failed.length) throw new Error($t("equalizer.room.not_kept"));
    toast.success($t("equalizer.levels.taken_off"));
  } catch (err) {
    toast.error(
      $t("equalizer.levels.failed", [(err as Error)?.message || String(err)]),
    );
  } finally {
    busy.value = false;
    emit("changed");
  }
}
</script>
