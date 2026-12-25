<template>
  <!-- The equalizer editor in place of MA's parametric EQ editor in a
       speaker's DSP settings. It edits the speaker's own parametric_eq filter; what that
       filter cannot play (band-pass, all-pass, GraphicEQ, delay) lives on the Equalizer page. -->
  <div class="eq-touch flex flex-col gap-3 p-3">
    <EqEditor v-model="model" native :graph-height="220">
      <template #toolbar>
        <EqImportButton native @imported="onImported" />
        <Button variant="secondary" size="sm" @click="exportApo">
          <Download class="size-4" />
          {{ $t("equalizer.export_apo") }}
        </Button>
        <PresetMenu :player-id="playerId" @choose="loadPreset" />
      </template>
    </EqEditor>
    <div
      class="flex flex-wrap items-center gap-2 text-xs text-muted-foreground"
    >
      <span>{{ $t("equalizer.native_note") }}</span>
      <RouterLink
        :to="playerId ? roomPage(playerId) : '/equalizer'"
        class="font-semibold text-primary hover:underline"
      >
        {{ $t("equalizer.open_page") }}
      </RouterLink>
    </div>
  </div>
</template>

<script setup lang="ts">
import { Button } from "@/components/ui/button";
import type { ParametricEQFilter } from "@/plugins/api/interfaces";
import { $t } from "@/plugins/i18n";
import { Download } from "@lucide/vue";
import { computed, ref, watch } from "vue";
import { useRoute } from "vue-router";
import { toast } from "vue-sonner";
import { toApoConfig } from "./apoImport";
import EqEditor from "./EqEditor.vue";
import "./equalizer.css";
import { guardScrolling } from "./saving/scrollGuard";
import EqImportButton from "./EqImportButton.vue";
import { needsFir } from "./fir";
import { fromParametricEq, nativeBandType, toParametricEq } from "./maDsp";
import { cloneModel, type EqModel } from "./model";
import { downloadText } from "./download";
import PresetMenu from "./PresetMenu.vue";
import { roomPage } from "./roomPath";

guardScrolling();

const filter = defineModel<ParametricEQFilter>({ required: true });

const filterJson = (f: ParametricEQFilter) =>
  JSON.stringify({
    type: f.type,
    enabled: f.enabled,
    preamp: f.preamp,
    per_channel_preamp: f.per_channel_preamp,
    bands: f.bands,
  });

const model = ref<EqModel>(fromParametricEq(filter.value));
let lastWritten = filterJson(toParametricEq(model.value));

// the editor's model goes back to the speaker's filter …
watch(
  model,
  (next) => {
    const peq = toParametricEq(next);
    const nextJson = filterJson(peq);
    if (nextJson === lastWritten && nextJson === filterJson(filter.value)) {
      return;
    }
    lastWritten = nextJson;
    filter.value = { ...filter.value, ...peq };
  },
  { deep: true },
);
// … and another filter (another speaker, a preset) comes into the editor
watch(
  () => filterJson(filter.value),
  (json) => {
    if (json !== lastWritten) {
      const incoming = fromParametricEq(filter.value);
      lastWritten = filterJson(toParametricEq(incoming));
      model.value = incoming;
    }
  },
);

// the settings page of one speaker: presets measured in another room are not offered here
const route = useRoute();
const playerId = computed(() => {
  const id = route?.params.playerId;
  return typeof id === "string" ? id : undefined;
});

function loadPreset(preset: EqModel) {
  const next = cloneModel(preset);
  model.value = {
    ...next,
    bands: next.bands.filter((b) => nativeBandType(b.type)),
    speakers: undefined,
    graphic: undefined,
    effects: undefined,
  };
  if (needsFir(preset)) toast.warning($t("equalizer.native_dropped"));
}
function onImported(imported: EqModel) {
  loadPreset(imported);
}
function exportApo() {
  downloadText("equalizer.txt", toApoConfig(model.value));
}
</script>
