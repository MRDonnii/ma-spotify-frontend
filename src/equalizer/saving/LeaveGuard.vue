<template>
  <AlertDialog :open="!!answer" @update:open="(open) => open || reply(false)">
    <AlertDialogContent class="eq-touch">
      <AlertDialogHeader>
        <AlertDialogTitle>{{ $t("equalizer.leave.title") }}</AlertDialogTitle>
        <AlertDialogDescription>{{ text }}</AlertDialogDescription>
      </AlertDialogHeader>
      <AlertDialogFooter>
        <Button variant="ghost" :disabled="busy" @click="reply(false)">{{
          $t("equalizer.leave.stay")
        }}</Button>
        <Button variant="secondary" :disabled="busy" @click="leave">{{
          $t("equalizer.leave.discard")
        }}</Button>
        <Button :disabled="busy" @click="saveAndLeave">
          <Spinner v-if="busy" class="size-4" />
          {{ saveLabel ?? $t("equalizer.save") }}
        </Button>
      </AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>
</template>

<script setup lang="ts">
// Asks before a page is left with changes that were not saved. Claude AI, 2026-12-23.
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { onBeforeUnmount, onMounted, ref, shallowRef } from "vue";
import {
  onBeforeRouteLeave,
  onBeforeRouteUpdate,
  type RouteLocationNormalized,
} from "vue-router";

const props = defineProps<{
  unsaved: boolean;
  /** what was changed */
  text: string;
  saveLabel?: string;
  /** says whether it was saved */
  save: () => Promise<boolean>;
  discard: () => void;
}>();

const answer = shallowRef<((go: boolean) => void) | null>(null);
const busy = ref(false);

function reply(go: boolean) {
  answer.value?.(go);
  answer.value = null;
}
function leave() {
  props.discard();
  reply(true);
}
async function saveAndLeave() {
  busy.value = true;
  try {
    reply(await props.save());
  } finally {
    busy.value = false;
  }
}

function ask() {
  if (!props.unsaved) return true;
  reply(false);
  return new Promise<boolean>((resolve) => (answer.value = resolve));
}
const samePage = (a: RouteLocationNormalized, b: RouteLocationNormalized) =>
  a.path === b.path && a.query.player === b.query.player;
const onBeforeUnload = (e: BeforeUnloadEvent) => {
  if (!props.unsaved) return;
  e.preventDefault();
  e.returnValue = "";
};
onMounted(() => window.addEventListener("beforeunload", onBeforeUnload));
onBeforeUnmount(() =>
  window.removeEventListener("beforeunload", onBeforeUnload),
);

onBeforeRouteLeave(ask);
onBeforeRouteUpdate((to, from) => samePage(to, from) || ask());
</script>
