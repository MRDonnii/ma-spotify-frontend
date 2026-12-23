<template>
  <div class="flex flex-wrap items-center gap-2">
    <NativeSelect
      :model-value="selectValue"
      class="h-9 min-w-48 max-w-full text-sm"
      :aria-label="$t('equalizer.preset')"
      @update:model-value="choose(String($event))"
    >
      <NativeSelectOption value="">{{ currentLabel }}</NativeSelectOption>
      <NativeSelectOptGroup
        v-if="ownNames.length"
        :label="$t('equalizer.own_presets')"
      >
        <NativeSelectOption
          v-for="name in ownNames"
          :key="name"
          :value="`own:${name}`"
        >
          {{ name }}
        </NativeSelectOption>
      </NativeSelectOptGroup>
      <NativeSelectOptGroup :label="$t('equalizer.builtin_presets')">
        <NativeSelectOption
          v-for="id in builtinIds"
          :key="id"
          :value="`builtin:${id}`"
        >
          {{ $t(`equalizer.builtin.${id}`) }}
        </NativeSelectOption>
      </NativeSelectOptGroup>
    </NativeSelect>
    <Button
      variant="secondary"
      size="sm"
      :disabled="!state.presetName || !modified"
      @click="save"
    >
      <Save class="size-4" />
      {{ $t("equalizer.save_preset") }}
    </Button>
    <Button variant="secondary" size="sm" @click="askName('save_as')">
      <CopyPlus class="size-4" />
      {{ $t("equalizer.save_as") }}
    </Button>
    <DropdownMenu>
      <DropdownMenuTrigger as-child>
        <Button
          variant="ghost"
          size="icon-sm"
          :aria-label="$t('equalizer.more')"
        >
          <EllipsisVertical class="size-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" class="eq-touch">
        <DropdownMenuItem
          :disabled="!state.presetName"
          @click="askName('rename')"
        >
          <Pencil class="size-4" />
          {{ $t("equalizer.rename") }}
        </DropdownMenuItem>
        <DropdownMenuItem :disabled="!state.presetName" @click="remove">
          <Trash2 class="size-4" />
          {{ $t("equalizer.delete") }}
        </DropdownMenuItem>
        <DropdownMenuItem @click="exportAll">
          <FileDown class="size-4" />
          {{ $t("equalizer.export_presets") }}
        </DropdownMenuItem>
        <DropdownMenuItem @click="exportApo">
          <Download class="size-4" />
          {{ $t("equalizer.export_apo") }}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
    <EqImportButton @imported="onImported" @presets="onPresets" />

    <Dialog v-model:open="nameOpen">
      <DialogContent class="eq-touch sm:max-w-[420px]">
        <DialogHeader>
          <DialogTitle>
            {{
              nameMode === "rename"
                ? $t("equalizer.rename")
                : $t("equalizer.save_as")
            }}
          </DialogTitle>
        </DialogHeader>
        <Input
          v-model="nameText"
          :placeholder="$t('equalizer.preset_name')"
          @keydown.enter="confirmName"
        />
        <p v-if="nameError" class="m-0 text-sm text-destructive">
          {{ nameError }}
        </p>
        <DialogFooter>
          <Button variant="ghost" @click="nameOpen = false">{{
            $t("cancel")
          }}</Button>
          <Button :disabled="!!nameError" @click="confirmName">{{
            $t("equalizer.save")
          }}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </div>
</template>

<script setup lang="ts">
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import {
  NativeSelect,
  NativeSelectOptGroup,
  NativeSelectOption,
} from "@/components/ui/native-select";
import { $t } from "@/plugins/i18n";
import {
  CopyPlus,
  Download,
  EllipsisVertical,
  FileDown,
  Pencil,
  Save,
  Trash2,
} from "@lucide/vue";
import { computed, ref } from "vue";
import { toast } from "vue-sonner";
import { toApoConfig } from "./apoImport";
import { downloadText } from "./download";
import EqImportButton from "./EqImportButton.vue";
import type { EqModel } from "./model";
import {
  BUILTIN_PRESETS,
  exportPresets,
  importPresets,
  nameProblem,
  presetModified,
} from "./presets";
import { useEqualizer } from "./useEqualizer";

const { state, setCurrent, savePreset, deletePreset, renamePreset, saveNow } =
  useEqualizer();

const ownNames = computed(() => Object.keys(state.value.presets));
const builtinIds = Object.keys(BUILTIN_PRESETS);
const modified = computed(() =>
  presetModified(
    state.value.current,
    state.value.presetName
      ? state.value.presets[state.value.presetName]
      : undefined,
  ),
);
const selectValue = computed(() =>
  state.value.presetName ? `own:${state.value.presetName}` : "",
);
const currentLabel = computed(() =>
  state.value.presetName ? $t("equalizer.unsaved") : $t("equalizer.current_eq"),
);

function choose(value: string) {
  if (value.startsWith("own:")) {
    const name = value.slice(4);
    const preset = state.value.presets[name];
    if (preset)
      setCurrent({ ...preset, effects: state.value.current.effects }, name);
  } else if (value.startsWith("builtin:")) {
    const make = BUILTIN_PRESETS[value.slice(8)];
    if (make)
      setCurrent({
        ...make(),
        effects: state.value.current.effects,
        speakers: state.value.current.speakers,
      });
  }
}

/** Told once the server has it; when it has not, the saving itself says so. */
async function tellSaved(saving: Promise<boolean>, text: string) {
  if (await saving) toast.success(text);
}
function save() {
  const name = state.value.presetName;
  if (name) void tellSaved(savePreset(name), $t("equalizer.saved", [name]));
}

const nameOpen = ref(false);
const nameMode = ref<"save_as" | "rename">("save_as");
const nameText = ref("");
const nameError = computed(() => {
  const problem = nameProblem(
    state.value.presets,
    nameText.value,
    nameMode.value === "rename" ? state.value.presetName : null,
  );
  return problem ? $t(`equalizer.name_problem.${problem}`) : "";
});
function askName(mode: "save_as" | "rename") {
  nameMode.value = mode;
  nameText.value = mode === "rename" ? (state.value.presetName ?? "") : "";
  nameOpen.value = true;
}
function confirmName() {
  if (nameError.value) return;
  const name = nameText.value.trim();
  const saving =
    nameMode.value === "rename" && state.value.presetName
      ? renamePreset(state.value.presetName, name)
      : savePreset(name);
  void tellSaved(saving, $t("equalizer.saved", [name]));
  nameOpen.value = false;
}
function remove() {
  const name = state.value.presetName;
  if (!name) return;
  void tellSaved(deletePreset(name), $t("equalizer.deleted", [name]));
}
function exportAll() {
  if (!ownNames.value.length) {
    toast.warning($t("equalizer.no_presets"));
    return;
  }
  downloadText(
    "equalizer-presets.json",
    exportPresets(state.value.presets),
    "application/json",
  );
}
function exportApo() {
  downloadText(
    `${state.value.presetName ?? "equalizer"}.txt`,
    toApoConfig(state.value.current),
  );
}
function onImported(model: EqModel, name: string) {
  setCurrent({
    ...model,
    effects: state.value.current.effects,
    speakers: state.value.current.speakers,
  });
  if (name) nameText.value = name;
}
function onPresets(text: string) {
  try {
    const { presets, added } = importPresets(state.value.presets, text);
    state.value.presets = presets;
    void tellSaved(saveNow(), $t("equalizer.presets_imported", [added.length]));
  } catch {
    toast.error($t("equalizer.import_failed"));
  }
}
</script>
