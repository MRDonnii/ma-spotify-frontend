<template>
  <AlertDialog
    :open="!!question"
    @update:open="(v) => !v && later(() => question?.answer(false))"
  >
    <AlertDialogContent class="eq-touch z-[100001]">
      <AlertDialogHeader>
        <AlertDialogTitle>{{
          $t("equalizer.house.move.confirm_title")
        }}</AlertDialogTitle>
        <AlertDialogDescription>{{ question?.text }}</AlertDialogDescription>
      </AlertDialogHeader>
      <AlertDialogFooter>
        <AlertDialogCancel>{{ $t("cancel") }}</AlertDialogCancel>
        <AlertDialogAction @click="question?.answer(true)">
          {{ $t("equalizer.house.move.confirm_yes") }}
        </AlertDialogAction>
      </AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>
</template>

<script setup lang="ts">
// Asks before the music is taken from someone else. Claude AI, 2026-12-20.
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
import type { MoveQuestion } from "./useMove";

defineProps<{ question: MoveQuestion | null }>();
/** after the dialog's own button has had its click */
const later = (fn: () => void) => setTimeout(fn);
</script>
