<template>
  <Dialog :open="open" @update:open="(v) => (v ? (open = v) : close())">
    <DialogContent
      class="eq-touch max-h-[92svh] overflow-y-auto sm:max-w-[480px]"
    >
      <DialogHeader class="text-left">
        <DialogTitle class="pr-6">{{
          $t("equalizer.ab.title", [roomName])
        }}</DialogTitle>
        <DialogDescription>{{ $t("equalizer.ab.intro") }}</DialogDescription>
      </DialogHeader>
      <p
        v-if="ab.problem.value"
        class="m-0 text-sm text-amber-600 dark:text-amber-400"
      >
        {{ $t(`equalizer.ab.problem_${ab.problem.value}`) }}
      </p>
      <template v-else-if="ab.plan.value">
        <p
          v-if="!ab.playing.value && !ab.switching.value"
          class="m-0 text-sm text-amber-600 dark:text-amber-400"
        >
          {{ $t("equalizer.ab.play_first") }}
        </p>
        <Button
          v-if="!ab.running.value"
          size="lg"
          :disabled="!ab.playing.value"
          @click="act(ab.start)"
        >
          {{ $t("equalizer.ab.start") }}
        </Button>
        <template v-else>
          <div class="grid grid-cols-2 gap-2" aria-live="polite">
            <div
              v-for="side in SIDES"
              :key="side"
              class="rounded-lg border p-4 text-center"
              :class="
                (side === 'with') === ab.withEq.value
                  ? 'border-primary bg-primary/10 font-semibold text-primary'
                  : 'text-muted-foreground'
              "
            >
              {{ $t(`equalizer.ab.${side}`) }}
            </div>
          </div>
          <Button
            size="lg"
            :disabled="ab.switching.value"
            @click="act(ab.toggle)"
          >
            <Spinner v-if="ab.switching.value" class="size-4" />
            <ArrowLeftRight v-else class="size-4" />
            {{
              ab.switching.value
                ? $t("equalizer.ab.switching")
                : $t("equalizer.ab.switch")
            }}
          </Button>
        </template>
        <p class="m-0 text-xs text-muted-foreground">{{ levelText }}</p>
      </template>
      <Spinner v-else class="mx-auto size-6" />
    </DialogContent>
  </Dialog>
</template>

<script setup lang="ts">
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import { $t } from "@/plugins/i18n";
import { ArrowLeftRight } from "@lucide/vue";
import { computed, toRef, watch } from "vue";
import { toast } from "vue-sonner";
import { num } from "./format";
import { useAbTest } from "./useAbTest";

const props = defineProps<{ playerId: string; roomName: string }>();
const emit = defineEmits<{ closed: [] }>();
const open = defineModel<boolean>("open", { required: true });

const SIDES = ["with", "without"] as const;
const ab = useAbTest(toRef(props, "playerId"));
const levelText = computed(() => {
  const db = ab.plan.value?.changeDb ?? 0;
  const key = db > 0 ? "level_with" : db < 0 ? "level_without" : "level_same";
  return $t(`equalizer.ab.${key}`, [num(Math.abs(db), 1)]);
});

async function act(action: () => Promise<void>) {
  try {
    await action();
  } catch (err) {
    toast.error(
      $t("equalizer.ab.failed", [(err as Error)?.message ?? String(err)]),
    );
  }
}
async function close() {
  // a switch on its way out is waited for, or the restore would be overtaken by it
  if (ab.switching.value) return;
  open.value = false;
  try {
    await ab.stop();
  } catch {
    toast.error($t("equalizer.measure.restore_failed"));
  }
  emit("closed");
}
watch(open, async (isOpen) => {
  if (!isOpen) return;
  await act(ab.prepare);
  if (!ab.plan.value && !ab.problem.value) open.value = false;
});
</script>
