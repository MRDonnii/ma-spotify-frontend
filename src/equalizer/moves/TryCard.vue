<template>
  <li
    class="flex min-w-0 list-none flex-col gap-2 rounded-md border p-3"
    :class="{ 'border-primary': best }"
  >
    <div class="flex items-start gap-2">
      <div class="min-w-0 flex-1">
        <p class="m-0 flex flex-wrap items-center gap-2 text-sm">
          <span class="font-semibold">{{
            $t("equalizer.moves.try", [item.n])
          }}</span>
          <Badge v-if="best">{{ $t("equalizer.moves.best") }}</Badge>
          <Badge v-if="now" variant="secondary">{{
            $t("equalizer.moves.now")
          }}</Badge>
        </p>
        <p v-if="item.note && !editing" class="m-0 mt-0.5 text-sm break-words">
          {{ item.note }}
        </p>
        <Input
          v-if="editing"
          ref="field"
          v-model="text"
          :maxlength="NOTE_LENGTH"
          class="mt-1 h-9"
          :aria-label="$t('equalizer.moves.note')"
          @keydown.enter="save"
          @keydown.esc.stop="editing = false"
          @blur="save"
        />
        <p class="m-0 mt-0.5 text-xs text-muted-foreground">
          {{ formatDate(item.measurement.date) }} ·
          {{ measurementDetails(item.measurement) }}
        </p>
      </div>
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
        <DropdownMenuContent
          align="end"
          class="eq-touch"
          @close-auto-focus="focusNote"
        >
          <DropdownMenuItem @click="edit">
            <Pencil class="size-4" />
            {{ $t("equalizer.moves.edit_note") }}
          </DropdownMenuItem>
          <DropdownMenuItem @click="emit('remove')">
            <Trash2 class="size-4" />
            {{ $t("equalizer.delete") }}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
    <dl class="m-0 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
      <template v-for="row in figureRows(figures)" :key="row.key">
        <dt class="text-muted-foreground">{{ row.label }}</dt>
        <dd class="m-0 text-right tabular-nums">{{ row.text }}</dd>
      </template>
    </dl>
    <Button
      variant="secondary"
      size="sm"
      class="mt-auto"
      :disabled="disabled"
      @click="emit('choose')"
      >{{ $t("equalizer.moves.make_eq") }}</Button
    >
  </li>
</template>

<script setup lang="ts">
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { $t } from "@/plugins/i18n";
import { EllipsisVertical, Pencil, Trash2 } from "@lucide/vue";
import { ref } from "vue";
import { formatDate, measurementDetails } from "../rooms/describe";
import { figureRows } from "./format";
import type { BassFigures } from "./score";
import { NOTE_LENGTH, type Try } from "./tries";

const props = defineProps<{
  item: Try;
  figures: BassFigures;
  best: boolean;
  /** the speaker stands here as far as is known */
  now: boolean;
  disabled: boolean;
}>();
const emit = defineEmits<{
  rename: [note: string];
  remove: [];
  choose: [];
}>();

const editing = ref(false);
const text = ref("");
const field = ref<InstanceType<typeof Input>>();
function edit() {
  text.value = props.item.note;
  editing.value = true;
}
/** The menu gives the focus back when it closes; the note wants it then. */
function focusNote(event: Event) {
  if (!editing.value) return;
  event.preventDefault();
  (field.value?.$el as HTMLInputElement | undefined)?.focus();
}
function save() {
  if (!editing.value) return;
  editing.value = false;
  if (text.value !== props.item.note) emit("rename", text.value);
}
</script>
