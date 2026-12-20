<template>
  <div class="flex flex-col gap-2">
    <h3 class="m-0 text-sm font-semibold">
      {{ $t("equalizer.house.wake.guide_title") }}
    </h3>
    <ol class="m-0 flex flex-col gap-1.5 pl-5 text-sm">
      <li v-for="n in STEPS" :key="n" class="[overflow-wrap:anywhere]">
        {{ $t(`equalizer.house.wake.guide_${n}`, [WAKE_BLUEPRINT_PATH]) }}
      </li>
    </ol>
    <Button
      variant="secondary"
      class="min-h-11 self-start"
      @click="saveBlueprint"
    >
      <Download class="size-4" />{{ $t("equalizer.house.wake.blueprint") }}
    </Button>
  </div>
</template>

<script setup lang="ts">
// How the wake-ups get into Home Assistant: the blueprint and what to do with it.
// Claude AI, 2026-12-20.
import { Button } from "@/components/ui/button";
import { $t } from "@/plugins/i18n";
import { Download } from "@lucide/vue";
import { toast } from "vue-sonner";
import { downloadText } from "../../download";
import blueprint from "./homeassistant/wake-up-music.yaml?raw";
import { WAKE_BLUEPRINT_PATH } from "./wake";

const STEPS = 4;
function saveBlueprint() {
  downloadText("wake-up-music.yaml", blueprint);
  toast.success($t("equalizer.house.wake.blueprint_saved"));
}
</script>
