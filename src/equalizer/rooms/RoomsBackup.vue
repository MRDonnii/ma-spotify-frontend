<template>
  <section class="flex flex-col gap-3 rounded-lg border bg-card p-4">
    <div>
      <h3 class="m-0 text-base font-bold">
        {{ $t("equalizer.backup.title") }}
      </h3>
      <p class="m-0 mt-0.5 text-sm text-muted-foreground">
        {{ $t("equalizer.backup.help") }}
      </p>
    </div>
    <div class="flex flex-wrap gap-2">
      <Button
        variant="secondary"
        size="sm"
        :disabled="!hasRooms"
        @click="download"
      >
        <Download class="size-4" />{{ $t("equalizer.backup.export") }}
      </Button>
      <Button variant="secondary" size="sm" @click="fileInput?.click()">
        <Upload class="size-4" />{{ $t("equalizer.backup.import") }}
      </Button>
      <input
        ref="fileInput"
        type="file"
        class="hidden"
        accept=".json,application/json"
        @change="choose"
      />
    </div>

    <AlertDialog
      :open="!!backup"
      @update:open="(v) => !v && !saving && (backup = null)"
    >
      <AlertDialogContent class="eq-touch">
        <AlertDialogHeader>
          <AlertDialogTitle>{{
            $t("equalizer.backup.preview")
          }}</AlertDialogTitle>
          <AlertDialogDescription>
            {{ $t("equalizer.backup.preview_help") }}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <ul
          class="m-0 flex max-h-[50svh] list-none flex-col gap-2 overflow-y-auto p-0 text-sm"
        >
          <li v-for="p in preview" :key="p.playerId">
            <span class="font-semibold">{{
              api.players[p.playerId]?.name ??
              p.name ??
              $t("equalizer.backup.unknown")
            }}</span>
            <span class="block text-muted-foreground">
              {{ $t("equalizer.backup.row", [p.added, p.present]) }}
              <template v-if="p.dropped">
                {{ $t("equalizer.backup.row_dropped", [p.dropped]) }}
              </template>
              <template v-if="!p.here">
                {{ $t("equalizer.backup.row_missing") }}
              </template>
            </span>
          </li>
        </ul>
        <AlertDialogFooter>
          <AlertDialogCancel>{{ $t("cancel") }}</AlertDialogCancel>
          <AlertDialogAction @click="confirm">{{
            $t("equalizer.backup.confirm")
          }}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </section>
</template>

<script setup lang="ts">
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { api } from "@/plugins/api";
import { $t } from "@/plugins/i18n";
import { Download, Upload } from "@lucide/vue";
import { computed, ref } from "vue";
import { toast } from "vue-sonner";
import { downloadText } from "../download";
import { activeEq } from "./activeVersion";
import { readRoomDsp } from "./applyRoom";
import {
  exportBackup,
  mergeBackup,
  NewerBackup,
  parseBackup,
  previewBackup,
} from "./backup";
import type { RoomsState } from "./roomData";
import { useRooms } from "./useRooms";

const { state, room, update } = useRooms();
const hasRooms = computed(() => Object.keys(state.value.rooms).length > 0);
const isHere = (id: string) => !!api.players[id];

const fileInput = ref<HTMLInputElement>();
const backup = ref<RoomsState | null>(null);
/** the version each room plays now: the import may not push it out */
const inUse = ref<Record<string, string | undefined>>({});
const saving = ref(false);
const preview = computed(() =>
  backup.value
    ? previewBackup(state.value, backup.value, isHere, inUse.value)
    : [],
);

function download() {
  downloadText(
    `equalizer-${new Date().toISOString().slice(0, 10)}.json`,
    exportBackup(state.value, (id) => api.players[id]?.name),
    "application/json",
  );
}
async function choose(e: Event) {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = "";
  if (!file) return;
  let parsed: RoomsState;
  try {
    parsed = parseBackup(await file.text());
  } catch (err) {
    toast.error(
      err instanceof NewerBackup
        ? $t("equalizer.save_newer")
        : $t("equalizer.backup.not_a_backup"),
    );
    return;
  }
  const active: Record<string, string | undefined> = {};
  try {
    await Promise.all(
      Object.keys(parsed.rooms)
        .filter(isHere)
        .map(async (id) => {
          const { config, irs } = await readRoomDsp(id);
          const a = activeEq(config, room(id), irs);
          if (a.kind === "version") active[id] = a.id;
        }),
    );
  } catch (err) {
    toast.error(
      $t("equalizer.room.load_failed", [
        (err as Error)?.message ?? String(err),
      ]),
    );
    return;
  }
  inUse.value = active;
  backup.value = parsed;
}
async function confirm() {
  const from = backup.value;
  if (!from) return;
  saving.value = true;
  const ok = await update((s) => mergeBackup(s, from, isHere, inUse.value));
  saving.value = false;
  backup.value = null;
  if (ok) toast.success($t("equalizer.backup.imported"));
}
</script>
