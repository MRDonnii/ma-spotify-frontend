<template>
  <!-- Spotify layout: the equalizer editor in place of MA's parametric EQ editor in a
       speaker's DSP settings. It edits the speaker's own parametric_eq filter; what that
       filter cannot play (band-pass, all-pass, GraphicEQ, delay) lives on the Equalizer page. -->
  <div class="flex flex-col gap-3 p-3">
    <EqEditor v-model="model" native :graph-height="220">
      <template #toolbar>
        <EqImportButton native @imported="onImported" />
        <Button variant="secondary" size="sm" @click="exportApo">
          <Download class="size-4" />
          {{ $t("spotify.eq.export_apo") }}
        </Button>
        <DropdownMenu v-if="presetChoices.length">
          <DropdownMenuTrigger as-child>
            <Button variant="secondary" size="sm">
              <ListMusic class="size-4" />
              {{ $t("spotify.eq.load_preset") }}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            <DropdownMenuItem
              v-for="choice in presetChoices"
              :key="choice.key"
              @click="loadPreset(choice.model())"
            >
              {{ choice.label }}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </template>
    </EqEditor>
    <div
      class="flex flex-wrap items-center gap-2 text-xs text-muted-foreground"
    >
      <span>{{ $t("spotify.eq.native_note") }}</span>
      <RouterLink
        to="/equalizer"
        class="font-semibold text-primary hover:underline"
      >
        {{ $t("spotify.eq.open_page") }}
      </RouterLink>
    </div>
  </div>
</template>

<script setup lang="ts">
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { ParametricEQFilter } from "@/plugins/api/interfaces";
import { $t } from "@/plugins/i18n";
import { Download, ListMusic } from "@lucide/vue";
import { computed, ref, watch } from "vue";
import { toast } from "vue-sonner";
import { toApoConfig } from "./apoImport";
import EqEditor from "./EqEditor.vue";
import EqImportButton from "./EqImportButton.vue";
import { needsFir } from "./fir";
import { fromParametricEq, nativeBandType, toParametricEq } from "./maDsp";
import { cloneModel, type EqModel } from "./model";
import { BUILTIN_PRESETS } from "./presets";
import { downloadText } from "./download";
import { useEqualizer } from "./useEqualizer";

const filter = defineModel<ParametricEQFilter>({ required: true });

const model = ref<EqModel>(fromParametricEq(filter.value));
let lastWritten = "";

// the editor's model goes back to the speaker's filter …
watch(
  model,
  (next) => {
    const peq = toParametricEq(next);
    lastWritten = JSON.stringify(peq);
    filter.value = { ...filter.value, ...peq };
  },
  { deep: true },
);
// … and another filter (another speaker, a preset) comes into the editor
const filterJson = (f: ParametricEQFilter) =>
  JSON.stringify({
    type: f.type,
    enabled: f.enabled,
    preamp: f.preamp,
    per_channel_preamp: f.per_channel_preamp,
    bands: f.bands,
  });
watch(
  () => filterJson(filter.value),
  (json) => {
    if (json !== lastWritten) model.value = fromParametricEq(filter.value);
  },
);

const { state } = useEqualizer();
const presetChoices = computed(() => [
  ...Object.entries(state.value.presets).map(([name, m]) => ({
    key: `own:${name}`,
    label: name,
    model: () => m,
  })),
  ...Object.entries(BUILTIN_PRESETS).map(([id, make]) => ({
    key: `builtin:${id}`,
    label: $t(`spotify.eq.builtin.${id}`),
    model: make,
  })),
]);

function loadPreset(preset: EqModel) {
  const next = cloneModel(preset);
  model.value = {
    ...next,
    bands: next.bands.filter((b) => nativeBandType(b.type)),
    speakers: undefined,
    graphic: undefined,
    effects: undefined,
  };
  if (needsFir(preset)) toast.warning($t("spotify.eq.native_dropped"));
}
function onImported(imported: EqModel) {
  loadPreset(imported);
}
function exportApo() {
  downloadText("equalizer.txt", toApoConfig(model.value));
}
</script>
