<template>
  <div class="flex min-w-0 max-w-2xl flex-col gap-2">
    <h3 class="m-0 text-sm font-semibold">
      {{ $t("equalizer.house.move.ha_title") }}
    </h3>
    <ol class="m-0 flex flex-col gap-1 pl-5 text-sm">
      <li v-for="n in STEPS" :key="n" class="[overflow-wrap:anywhere]">
        {{ $t(`equalizer.house.move.ha_do_${n}`, [MOVE_BLUEPRINT_PATH]) }}
      </li>
    </ol>
    <pre
      class="m-0 max-h-72 overflow-auto rounded-md bg-muted p-3 text-xs leading-relaxed"
    ><code>{{ yaml }}</code></pre>
    <div class="flex flex-wrap gap-2">
      <Button class="min-h-11 max-sm:w-full" @click="copy">
        <Copy class="size-4" />{{ $t("equalizer.house.move.ha_copy") }}
      </Button>
      <Button
        variant="secondary"
        class="min-h-11 max-sm:w-full"
        @click="saveBlueprint"
      >
        <Download class="size-4" />{{ $t("equalizer.house.move.ha_blueprint") }}
      </Button>
    </div>
  </div>
</template>

<script setup lang="ts">
// What to paste into Home Assistant: the blueprint once, and an automation per room.
// Claude AI, 2026-12-20.
import { Button } from "@/components/ui/button";
import { copyToClipboard } from "@/helpers/utils";
import { api } from "@/plugins/api";
import { $t } from "@/plugins/i18n";
import { Copy, Download } from "@lucide/vue";
import { computed } from "vue";
import { toast } from "vue-sonner";
import { downloadText } from "../../download";
import blueprint from "./homeassistant/move-music-here.yaml?raw";
import {
  MOVE_BLUEPRINT_PATH,
  moveAutomationYaml,
  moveSettings,
} from "./settings";

const STEPS = 5;
const yaml = computed(() => {
  const room = moveSettings.value.room;
  const name = room ? (api.players[room]?.name ?? null) : null;
  return moveAutomationYaml(
    moveSettings.value,
    name
      ? $t("equalizer.house.move.ha_alias", [name])
      : $t("equalizer.house.move.ha_alias_any"),
  );
});
async function copy() {
  if (await copyToClipboard(yaml.value))
    toast.success($t("equalizer.house.move.copied"));
  else toast.error($t("equalizer.house.move.copy_failed"));
}
function saveBlueprint() {
  downloadText("move-music-here.yaml", blueprint);
  toast.success($t("equalizer.house.move.ha_blueprint_saved"));
}
</script>
