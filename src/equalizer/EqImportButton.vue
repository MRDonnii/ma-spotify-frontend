<template>
  <Button variant="secondary" size="sm" @click="open = true">
    <Upload class="size-4" />
    {{ $t("equalizer.import") }}
  </Button>
  <Dialog v-model:open="open">
    <DialogContent class="eq-touch sm:max-w-[620px]">
      <DialogHeader>
        <DialogTitle>{{ $t("equalizer.import_title") }}</DialogTitle>
        <DialogDescription>
          {{
            native
              ? $t("equalizer.import_help_native")
              : $t("equalizer.import_help")
          }}
        </DialogDescription>
      </DialogHeader>

      <div class="flex flex-col gap-3">
        <div class="flex flex-wrap items-center gap-2">
          <Button variant="secondary" @click="fileInput?.click()">
            <FileUp class="size-4" />
            {{ $t("equalizer.choose_file") }}
          </Button>
          <span class="truncate text-sm text-muted-foreground">
            {{ fileName || $t("equalizer.no_file") }}
          </span>
          <input
            ref="fileInput"
            type="file"
            class="hidden"
            accept=".txt,.cfg,.json,.csv,text/plain,application/json"
            @change="onFile"
          />
        </div>
        <Textarea
          v-model="text"
          rows="5"
          class="font-mono text-xs"
          :placeholder="$t('equalizer.paste_placeholder')"
        />

        <!-- what the text holds -->
        <div v-if="presetCount" class="rounded-md bg-muted/50 p-3 text-sm">
          {{ $t("equalizer.import_presets_found", [presetCount]) }}
        </div>
        <div
          v-else-if="parsed"
          class="flex flex-col gap-2 rounded-md bg-muted/50 p-3 text-sm"
        >
          <p>
            {{
              $t("equalizer.import_summary", [
                parsed.model.bands.length,
                num(parsed.model.preamp, 1),
              ])
            }}
            <span v-if="parsed.model.graphic?.length">
              {{
                $t("equalizer.import_graphic", [parsed.model.graphic.length])
              }}
            </span>
          </p>
          <div v-if="notTransferred.length">
            <p class="font-semibold text-amber-600 dark:text-amber-400">
              {{ $t("equalizer.not_transferred") }}
            </p>
            <ul
              class="mt-1 max-h-40 list-disc overflow-auto pl-5 text-xs text-muted-foreground"
            >
              <li v-for="(item, i) in notTransferred" :key="i">
                <code>{{ item.line }}</code> – {{ item.reason }}
              </li>
            </ul>
          </div>
        </div>
      </div>

      <DialogFooter>
        <Button variant="ghost" @click="open = false">{{
          $t("cancel")
        }}</Button>
        <Button
          :disabled="
            !parsed?.model.bands.length &&
            !parsed?.model.graphic?.length &&
            !presetCount
          "
          @click="use"
        >
          {{ $t("equalizer.use_import") }}
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>

<script setup lang="ts">
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { $t } from "@/plugins/i18n";
import { FileUp, Upload } from "@lucide/vue";
import { computed, ref, watch } from "vue";
import { toast } from "vue-sonner";
import { parseApoConfig } from "./apoImport";
import { decodeText } from "./download";
import { num } from "./format";
import { nativeBandType } from "./maDsp";
import type { EqModel } from "./model";
import { isPresetFile } from "./presets";

const props = withDefaults(defineProps<{ native?: boolean }>(), {
  native: false,
});
const emit = defineEmits<{
  imported: [model: EqModel, name: string];
  presets: [fileText: string];
}>();

const open = ref(false);
const text = ref("");
const fileName = ref("");
const fileInput = ref<HTMLInputElement>();

watch(open, (isOpen) => {
  if (isOpen) return;
  text.value = "";
  fileName.value = "";
});

async function onFile(e: Event) {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = "";
  if (!file) return;
  try {
    text.value = decodeText(await file.arrayBuffer());
    fileName.value = file.name;
  } catch {
    toast.error($t("equalizer.import_failed"));
  }
}

const presetCount = computed(() => {
  if (props.native || !isPresetFile(text.value)) return 0;
  try {
    return Object.keys(
      (JSON.parse(text.value.replace(/^﻿/, "")) as { presets: object }).presets,
    ).length;
  } catch {
    return 0;
  }
});

const parsed = computed(() =>
  text.value.trim() && !presetCount.value ? parseApoConfig(text.value) : null,
);

/** Everything left out, with the reason in words; in a speaker's settings also what only
 *  the Equalizer page can play. */
const notTransferred = computed(() => {
  if (!parsed.value) return [];
  const list = parsed.value.skipped.map((s) => ({
    line: s.line,
    reason: $t(`equalizer.skip.${s.reason}`, s.args ?? []),
  }));
  if (props.native) {
    for (const band of parsed.value.model.bands) {
      if (!nativeBandType(band.type)) {
        list.push({
          line: `${band.type} ${Math.round(band.freq)} Hz`,
          reason: $t("equalizer.skip.page_only"),
        });
      }
    }
    if (parsed.value.model.graphic?.length) {
      list.push({ line: "GraphicEQ", reason: $t("equalizer.skip.page_only") });
    }
  }
  return list;
});

function use() {
  if (presetCount.value) {
    emit("presets", text.value);
  } else if (parsed.value) {
    emit(
      "imported",
      parsed.value.model,
      fileName.value.replace(/\.[^.]+$/, ""),
    );
    if (parsed.value.skipped.length) {
      toast.warning(
        $t("equalizer.import_partial", [parsed.value.skipped.length]),
      );
    } else {
      toast.success($t("equalizer.import_done"));
    }
  }
  open.value = false;
}
</script>
