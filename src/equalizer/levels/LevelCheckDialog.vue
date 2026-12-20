<template>
  <Dialog :open="open" @update:open="(v) => (v ? (open = v) : leave())">
    <DialogContent
      class="eq-touch eq-measure max-h-[92svh] overflow-y-auto sm:max-w-[640px]"
      @interact-outside="(e) => flow.step === 'run' && e.preventDefault()"
    >
      <DialogHeader class="text-left">
        <DialogTitle class="flex items-center gap-2 pr-6">
          <Scale class="size-5 shrink-0 text-primary" />
          <span class="min-w-0 truncate">{{
            flow.step === "run" && flow.player
              ? flow.player.name
              : $t("equalizer.levels.title")
          }}</span>
        </DialogTitle>
        <DialogDescription>{{
          $t(`equalizer.levels.step_${flow.step}`)
        }}</DialogDescription>
      </DialogHeader>
      <LevelSetup v-if="flow.step === 'setup'" v-model:flow="flow" />
      <LevelRooms
        v-else-if="flow.step === 'rooms'"
        v-model:flow="flow"
        @done="open = false"
      />
      <LevelRun v-else v-model:flow="flow" />
    </DialogContent>
  </Dialog>
</template>

<script setup lang="ts">
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { $t } from "@/plugins/i18n";
import { Scale } from "@lucide/vue";
import { ref, watch } from "vue";
import LevelRooms from "./LevelRooms.vue";
import LevelRun from "./LevelRun.vue";
import LevelSetup from "./LevelSetup.vue";
import { useLevelCheck } from "./useLevelCheck";

const emit = defineEmits<{ checked: [] }>();
const open = defineModel<boolean>("open", { required: true });
const flow = ref(useLevelCheck(() => emit("checked")));
watch(open, (isOpen) => void (isOpen ? flow.value.open() : flow.value.close()));
/** Closing while the test sound plays only stops it, so a place already heard is not lost. */
function leave() {
  if (flow.value.stoppable) flow.value.stop();
  else open.value = false;
}
</script>
