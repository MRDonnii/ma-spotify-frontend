<template>
  <Dialog v-model:open="open">
    <DialogContent
      class="eq-touch eq-measure max-h-[92svh] overflow-y-auto sm:max-w-[520px] [&>button]:after:absolute [&>button]:after:-inset-3 [&>button]:after:content-['']"
      @interact-outside="
        (e: Event) => test.phase !== 'intro' && e.preventDefault()
      "
    >
      <DialogHeader class="text-left">
        <DialogTitle class="pr-6">{{
          $t("equalizer.taste.dialog_title", [roomName])
        }}</DialogTitle>
        <DialogDescription :class="{ 'sr-only': test.phase === 'result' }">{{
          $t("equalizer.taste.intro")
        }}</DialogDescription>
      </DialogHeader>

      <div
        v-if="test.phase === 'ending' || test.waiting"
        class="flex flex-col items-center gap-3 py-10 text-center"
        role="status"
      >
        <Spinner class="size-6" />
        <p class="m-0 text-sm">
          {{
            test.waiting
              ? $t("equalizer.taste.waiting")
              : $t("equalizer.taste.ending")
          }}
        </p>
      </div>

      <TasteRound v-else-if="test.phase === 'round'" :test="test" />

      <div
        v-else-if="test.phase === 'result' && test.result"
        class="flex flex-col gap-2"
        role="status"
      >
        <component
          :is="liked ? Heart : Info"
          class="size-8"
          :class="liked ? 'text-primary' : 'text-muted-foreground'"
        />
        <h3 class="m-0 text-xl font-bold">{{ resultTitle }}</h3>
        <p v-if="liked" class="m-0 text-base">
          {{ $t("equalizer.taste.you_like", [sayTaste(liked, say)]) }}
        </p>
        <p class="m-0 text-sm text-muted-foreground">{{ resultText }}</p>
      </div>

      <!-- one element: on a phone the row between the top and the buttons fills the screen -->
      <div v-else class="flex flex-col gap-4">
        <p
          v-if="test.stopped"
          class="m-0 flex gap-2 rounded-md bg-amber-500/10 p-3 text-sm"
          role="status"
        >
          <TriangleAlert
            class="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400"
          />
          {{ $t(`equalizer.taste.stopped_${test.stopped}`) }}
        </p>
        <ul class="m-0 flex list-none flex-col gap-3 p-0 text-sm">
          <li v-for="s in steps" :key="s.text" class="flex gap-3">
            <component
              :is="s.icon"
              class="mt-0.5 size-5 shrink-0 text-primary"
            />
            {{ s.text }}
          </li>
        </ul>
        <p
          v-if="!test.ready"
          class="m-0 text-sm text-amber-600 dark:text-amber-400"
        >
          {{ $t("equalizer.taste.play_first", [roomName]) }}
        </p>
      </div>

      <DialogFooter v-if="!test.waiting && test.phase !== 'ending'">
        <Button
          v-if="test.phase === 'round'"
          variant="ghost"
          @click="test.stop()"
        >
          {{ $t("equalizer.taste.stop") }}
        </Button>
        <template v-else-if="test.phase === 'result'">
          <template v-if="liked">
            <Button variant="secondary" :disabled="saving" @click="keep(false)">
              {{ $t("equalizer.taste.save") }}
            </Button>
            <Button class="eq-big" :disabled="saving" @click="keep(true)">
              <Spinner v-if="saving" class="size-4" />
              <Check v-else class="size-4" />
              {{ $t("equalizer.taste.save_use", [roomName]) }}
            </Button>
          </template>
          <template v-else>
            <Button variant="secondary" @click="open = false">
              {{ $t("close") }}
            </Button>
            <Button :disabled="!test.ready" @click="test.start()">
              {{ $t("equalizer.taste.retry") }}
            </Button>
          </template>
        </template>
        <Button
          v-else
          class="eq-big"
          size="lg"
          :disabled="!test.ready"
          @click="test.start()"
        >
          <Play class="size-4" />
          {{ $t("equalizer.taste.start") }}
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
import { Spinner } from "@/components/ui/spinner";
import { $t } from "@/plugins/i18n";
import {
  Check,
  Heart,
  Info,
  ListMusic,
  Pause,
  Play,
  Repeat2,
  TriangleAlert,
  Undo2,
  Volume1,
} from "@lucide/vue";
import { useWakeLock } from "@vueuse/core";
import { computed, ref, toRef, watch } from "vue";
import { toast } from "vue-sonner";
import type { EqTaste } from "../model";
import { sayTaste } from "./onRoom";
import { QUICK, roundsOf } from "./search";
import TasteRound from "./TasteRound.vue";
import { useTaste } from "./useTaste";
import { useTasteTest } from "./useTasteTest";
import type { Worn } from "./variants";

const props = defineProps<{
  playerId: string;
  roomName: string;
  /** where the speaker stops playing bass, Hz */
  limit?: number;
  /** the taste the speaker plays with already */
  worn?: Worn;
}>();
const emit = defineEmits<{ use: [taste: EqTaste]; closed: [] }>();
const open = defineModel<boolean>("open", { required: true });

const say = (key: string, args: string[] = []) => $t(key, args);
const { save } = useTaste();
const test = useTasteTest(
  toRef(props, "playerId"),
  toRef(props, "limit"),
  toRef(props, "worn"),
);
const steps = computed(() => [
  { icon: ListMusic, text: $t("equalizer.taste.step_song") },
  {
    icon: Repeat2,
    text: $t("equalizer.taste.step_rounds", [String(roundsOf(QUICK))]),
  },
  { icon: Pause, text: $t("equalizer.taste.step_breaks") },
  { icon: Volume1, text: $t("equalizer.taste.step_level") },
  { icon: Undo2, text: $t("equalizer.taste.step_back") },
]);

const liked = computed(() =>
  test.result?.kind === "taste" ? test.result.taste : null,
);
const resultName = computed(() =>
  liked.value ? "found" : (test.result?.kind ?? "same"),
);
const resultTitle = computed(() =>
  $t(`equalizer.taste.${resultName.value}_title`),
);
const resultText = computed(() =>
  $t(`equalizer.taste.${resultName.value}_text`),
);

const saving = ref(false);
async function keep(use: boolean) {
  const taste = liked.value;
  if (!taste) return;
  saving.value = true;
  const saved = await save(taste);
  saving.value = false;
  if (!saved) {
    toast.error($t("equalizer.taste.save_failed"));
    return;
  }
  toast.success($t("equalizer.taste.saved"));
  if (use) emit("use", taste);
  open.value = false;
}

// the screen stays on, or the phone would let go of the test
const screen = useWakeLock();
watch(
  () => test.phase === "round",
  (on) => {
    if (!screen.isSupported.value) return;
    void (on ? screen.request("screen") : screen.release()).catch(
      () => undefined,
    );
  },
);
watch(open, (isOpen) => {
  if (isOpen) {
    if (test.phase === "result") test.phase = "intro";
    test.stopped = null;
    return;
  }
  // closing is stopping; the sound is put back behind the closed dialog
  void test.stop().finally(() => emit("closed"));
});
</script>
