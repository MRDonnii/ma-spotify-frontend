<template>
  <section class="flex flex-col gap-3 rounded-lg border bg-card p-4">
    <div>
      <h2 class="m-0 text-lg font-bold">
        {{ $t("equalizer.room.same_title") }}
      </h2>
      <p class="m-0 mt-0.5 text-sm text-muted-foreground">
        {{ $t("equalizer.room.same_help") }}
      </p>
    </div>
    <div class="flex flex-wrap items-center gap-2">
      <NativeSelect
        v-model="chosen"
        :aria-label="$t('equalizer.room.same_choose')"
      >
        <NativeSelectOption value="">
          {{ $t("equalizer.room.same_choose") }}
        </NativeSelectOption>
        <NativeSelectOption
          v-for="p in speakers"
          :key="p.player_id"
          :value="p.player_id"
        >
          {{ p.name }}
        </NativeSelectOption>
      </NativeSelect>
      <Button v-if="target" :disabled="saving" @click="asking = true">
        {{ $t("equalizer.room.same_move", [target.name]) }}
      </Button>
    </div>
    <AlertDialog v-model:open="asking">
      <AlertDialogContent class="eq-touch">
        <AlertDialogHeader>
          <AlertDialogTitle>{{
            $t("equalizer.room.same_confirm", [target?.name ?? ""])
          }}</AlertDialogTitle>
          <AlertDialogDescription>{{
            $t("equalizer.room.same_text")
          }}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{{ $t("cancel") }}</AlertDialogCancel>
          <AlertDialogAction @click="move">{{
            $t("equalizer.room.same_move", [target?.name ?? ""])
          }}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </section>
</template>

<script setup lang="ts">
// "This is the same speaker": what is saved for one that is gone, moved to one that is here. A
// name is only a guess, so the user chooses and confirms. Claude AI, 2026-12-20.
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
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import { api } from "@/plugins/api";
import { $t } from "@/plugins/i18n";
import { computed, ref } from "vue";
import { toast } from "vue-sonner";
import { eqCandidates } from "../speakers";
import { moveRoom } from "./moveRoom";
import { useRooms } from "./useRooms";

const props = defineProps<{
  /** the id that is gone */
  from: string;
  /** what the speaker was called */
  name: string;
}>();
const emit = defineEmits<{ moved: [playerId: string] }>();

const { update } = useRooms();
const speakers = computed(() => eqCandidates(Object.values(api.players)));
const picked = ref<string>();
const chosen = computed({
  get: () =>
    picked.value ??
    (
      speakers.value.find((p) => p.legacy_ids?.includes(props.from)) ??
      speakers.value.find((p) => p.name === props.name)
    )?.player_id ??
    "",
  set: (id) => {
    picked.value = id;
  },
});
const target = computed(() =>
  speakers.value.find((p) => p.player_id === chosen.value),
);
const asking = ref(false);
const saving = ref(false);
async function move() {
  const to = target.value;
  if (!to) return;
  saving.value = true;
  const ok = await update((s) =>
    moveRoom(s, props.from, to.player_id, $t("equalizer.room.by_hand_name")),
  );
  saving.value = false;
  if (!ok) return;
  toast.success($t("equalizer.room.same_done", [to.name]));
  emit("moved", to.player_id);
}
</script>
