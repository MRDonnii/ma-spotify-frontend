<template>
  <section class="flex flex-col gap-3 rounded-lg border bg-card p-4">
    <div>
      <h2 class="m-0 text-lg font-bold">
        {{ $t("equalizer.room.versions") }}
      </h2>
      <p class="m-0 mt-0.5 text-sm" :class="statusClass">{{ statusText }}</p>
    </div>

    <ul
      v-if="shownEntries.length || before"
      class="m-0 flex list-none flex-col divide-y divide-border p-0"
    >
      <li
        v-for="entry in shownEntries"
        :key="entry.id"
        class="flex flex-wrap items-center gap-x-3 gap-y-2 py-3"
      >
        <div class="min-w-40 flex-1">
          <p class="m-0 flex flex-wrap items-center gap-2 text-sm">
            <span class="font-semibold">{{ titleOf(entry) }}</span>
            <span v-if="entry.name">{{ entry.name }}</span>
            <Badge v-if="entry.archived" variant="outline">{{
              $t("equalizer.room.archived")
            }}</Badge>
            <Badge v-if="entry.id === activeId">{{
              $t("equalizer.room.in_use")
            }}</Badge>
            <Badge v-else-if="entry.id === shownId" variant="secondary">{{
              $t("equalizer.room.shown")
            }}</Badge>
          </p>
          <p class="m-0 mt-0.5 text-xs text-muted-foreground">
            {{ detailsOf(entry) }}
          </p>
        </div>
        <div class="ml-auto flex items-center gap-1">
          <Button
            variant="ghost"
            size="sm"
            @click="entry.version ? emit('show', entry) : emit('result', entry)"
          >
            {{
              entry.version
                ? $t("equalizer.room.show")
                : $t("equalizer.room.show_result")
            }}
          </Button>
          <Button
            v-if="entry.version"
            variant="secondary"
            size="sm"
            :disabled="busy || (entry.id === activeId && !switchedOff)"
            @click="emit('use', entry)"
          >
            {{ $t("equalizer.room.use_version") }}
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
                v-if="entry.version && entry.measurement"
                @click="emit('result', entry)"
              >
                <AudioLines class="size-4" />
                {{ $t("equalizer.room.show_result") }}
              </DropdownMenuItem>
              <DropdownMenuItem @click="askName(entry)">
                <Pencil class="size-4" />
                {{ $t("equalizer.rename") }}
              </DropdownMenuItem>
              <DropdownMenuItem @click="removing = entry">
                <Trash2 class="size-4" />
                {{ $t("equalizer.delete") }}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </li>

      <li v-if="before" class="flex flex-wrap items-center gap-3 py-3">
        <div class="min-w-40 flex-1">
          <p class="m-0 flex flex-wrap items-center gap-2 text-sm">
            <span class="font-semibold">{{ $t("equalizer.room.before") }}</span>
            <Badge v-if="active?.kind === 'before'">{{
              $t("equalizer.room.in_use")
            }}</Badge>
          </p>
          <p class="m-0 mt-0.5 text-xs text-muted-foreground">
            {{ formatDate(before.date) }} ·
            {{ $t("equalizer.room.before_help") }}
          </p>
        </div>
        <Button
          variant="secondary"
          size="sm"
          :disabled="busy || active?.kind === 'before'"
          @click="emit('use-before')"
        >
          {{ $t("equalizer.room.use_version") }}
        </Button>
      </li>
    </ul>
    <Button
      v-if="archivedCount"
      variant="ghost"
      size="sm"
      class="self-start"
      @click="showArchived = !showArchived"
    >
      {{
        showArchived
          ? $t("equalizer.room.hide_archived")
          : $t("equalizer.room.show_archived", [archivedCount])
      }}
    </Button>
    <p class="m-0 text-xs text-muted-foreground">
      {{ $t("equalizer.room.keep_rule", [MAX_ENTRIES]) }}
    </p>

    <Dialog v-model:open="nameOpen">
      <DialogContent class="eq-touch sm:max-w-[420px]">
        <DialogHeader>
          <DialogTitle>{{ $t("equalizer.rename") }}</DialogTitle>
          <DialogDescription>{{
            naming ? titleOf(naming) : ""
          }}</DialogDescription>
        </DialogHeader>
        <Input
          v-model="nameText"
          maxlength="40"
          :aria-label="$t('equalizer.room.name')"
          :placeholder="$t('equalizer.room.name')"
          @keydown.enter="saveName"
        />
        <DialogFooter>
          <Button @click="saveName">{{ $t("equalizer.save") }}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>

    <AlertDialog
      :open="!!removing"
      @update:open="(v) => !v && (removing = null)"
    >
      <AlertDialogContent class="eq-touch">
        <AlertDialogHeader>
          <AlertDialogTitle>{{
            $t("equalizer.room.delete_title", [
              removing ? titleOf(removing) : "",
            ])
          }}</AlertDialogTitle>
          <AlertDialogDescription>
            {{
              removing?.id === activeId
                ? $t("equalizer.room.delete_active")
                : $t("equalizer.room.delete_text")
            }}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{{ $t("cancel") }}</AlertDialogCancel>
          <AlertDialogAction @click="confirmRemove">
            {{ $t("equalizer.delete") }}
          </AlertDialogAction>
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
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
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
import { $t } from "@/plugins/i18n";
import { AudioLines, EllipsisVertical, Pencil, Trash2 } from "@lucide/vue";
import { computed, ref } from "vue";
import type { ActiveEq } from "./activeVersion";
import { formatDate, measurementDetails } from "./describe";
import { MAX_ENTRIES, type Room, type RoomEntry } from "./roomData";

const props = defineProps<{
  entries: RoomEntry[];
  before?: Room["before"];
  /** null while the speaker's EQ is not known */
  active: ActiveEq | null;
  shownId: string | null;
  busy: boolean;
}>();
const emit = defineEmits<{
  show: [entry: RoomEntry];
  result: [entry: RoomEntry];
  use: [entry: RoomEntry];
  "use-before": [];
  rename: [id: string, name: string];
  remove: [id: string];
}>();

const activeId = computed(() =>
  props.active?.kind === "version" ? props.active.id : null,
);
const switchedOff = computed(
  () => props.active?.kind === "version" && props.active.off,
);
const statusText = computed(() => {
  const a = props.active;
  if (!a) return "";
  if (a.kind === "changed" && !props.entries.length)
    return $t("equalizer.room.status_unsaved");
  if (a.kind === "changed") return $t("equalizer.room.status_changed");
  if (a.kind === "before") return $t("equalizer.room.status_before");
  if (a.kind === "flat")
    return props.entries.length
      ? $t("equalizer.room.status_flat")
      : $t("equalizer.room.status_none");
  const n = props.entries.find((e) => e.id === a.id)?.version?.n ?? 0;
  return a.off
    ? $t("equalizer.room.status_off", [n])
    : $t("equalizer.room.status_version", [n]);
});
const statusClass = computed(() =>
  (props.active?.kind === "changed" && props.entries.length) ||
  switchedOff.value
    ? "text-amber-600 dark:text-amber-400"
    : "text-muted-foreground",
);

const showArchived = ref(false);
const archivedCount = computed(
  () => props.entries.filter((e) => e.archived).length,
);
const shownEntries = computed(() =>
  // one from before a move that plays all the same is always shown
  props.entries.filter(
    (e) => !e.archived || showArchived.value || e.id === activeId.value,
  ),
);

const titleOf = (e: RoomEntry) =>
  e.version
    ? $t("equalizer.room.version", [e.version.n])
    : $t("equalizer.room.unused_measurement");
const detailsOf = (e: RoomEntry) =>
  [
    formatDate(e.date),
    e.measurement
      ? measurementDetails(e.measurement)
      : $t("equalizer.room.by_hand"),
  ].join(" · ");

const naming = ref<RoomEntry | null>(null);
const nameText = ref("");
const nameOpen = computed({
  get: () => !!naming.value,
  set: (v) => {
    if (!v) naming.value = null;
  },
});
function askName(entry: RoomEntry) {
  naming.value = entry;
  nameText.value = entry.name ?? "";
}
function saveName() {
  if (naming.value) emit("rename", naming.value.id, nameText.value);
  naming.value = null;
}

const removing = ref<RoomEntry | null>(null);
function confirmRemove() {
  if (removing.value) emit("remove", removing.value.id);
  removing.value = null;
}
</script>
