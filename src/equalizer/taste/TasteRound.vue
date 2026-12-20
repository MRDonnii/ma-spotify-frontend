<template>
  <div class="flex flex-col gap-5">
    <div class="flex flex-col gap-2">
      <p class="m-0 text-sm font-medium">
        {{
          $t("equalizer.taste.round", [
            String(test.round),
            String(Math.max(test.round, test.rounds)),
          ])
        }}
      </p>
      <div class="flex gap-1" aria-hidden="true">
        <span
          v-for="n in Math.max(test.round, test.rounds)"
          :key="n"
          class="h-1.5 flex-1 rounded-full"
          :class="n <= test.round ? 'bg-primary' : 'bg-muted'"
        ></span>
      </div>
    </div>

    <div class="grid grid-cols-2 gap-3">
      <button
        v-for="s in SIDES"
        :key="s"
        type="button"
        class="flex min-h-32 flex-col items-center justify-center gap-1 rounded-xl border-2 p-3 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-disabled:cursor-default"
        :class="
          test.side === s || going === s
            ? 'border-primary bg-primary/10'
            : 'border-border bg-card'
        "
        :aria-pressed="test.side === s"
        :aria-label="$t('equalizer.taste.listen', [s])"
        :aria-disabled="test.switching"
        @click="listen(s)"
      >
        <span class="text-4xl font-extrabold">{{ s }}</span>
        <span
          class="flex min-h-5 items-center gap-1.5 text-center text-sm text-muted-foreground"
        >
          <Spinner v-if="going === s" class="size-4" />
          <Volume2
            v-else-if="test.side === s && test.playing"
            class="size-4 text-primary"
          />
          <Check v-else-if="test.heard[s]" class="size-4" />
          {{ status(s) }}
        </span>
      </button>
    </div>
    <p class="sr-only" aria-live="polite">
      {{ test.side ? `${test.side}: ${status(test.side)}` : "" }}
    </p>

    <p
      v-if="!test.playing && !test.switching"
      class="m-0 text-sm text-amber-600 dark:text-amber-400"
    >
      {{ $t("equalizer.taste.paused") }}
    </p>

    <fieldset class="m-0 flex min-w-0 flex-col gap-2 border-0 p-0">
      <legend class="mb-2 p-0 text-base font-bold">
        {{ $t("equalizer.taste.question") }}
      </legend>
      <div class="grid grid-cols-2 gap-3">
        <Button
          v-for="s in SIDES"
          :key="s"
          size="lg"
          class="min-h-12 aria-disabled:cursor-default aria-disabled:opacity-50"
          :aria-disabled="!canChoose"
          @click="test.choose(s)"
        >
          {{ $t("equalizer.taste.best", [s]) }}
        </Button>
      </div>
      <Button
        variant="secondary"
        size="lg"
        class="min-h-12 aria-disabled:cursor-default aria-disabled:opacity-50"
        :aria-disabled="!canChoose"
        @click="test.choose('same')"
      >
        {{ $t("equalizer.taste.no_difference") }}
      </Button>
      <p class="m-0 text-sm text-muted-foreground">
        {{
          test.heard.A && test.heard.B
            ? $t("equalizer.taste.free")
            : $t("equalizer.taste.hear_both")
        }}
      </p>
    </fieldset>
    <p v-if="test.slow" class="m-0 rounded-md bg-muted/50 p-3 text-sm">
      {{ $t("equalizer.taste.slow") }}
    </p>
  </div>
</template>

<script setup lang="ts">
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { $t } from "@/plugins/i18n";
import { Check, Volume2 } from "@lucide/vue";
import { computed, ref } from "vue";
import type { Side, TasteTest } from "./useTasteTest";

const props = defineProps<{ test: TasteTest }>();

const SIDES: Side[] = ["A", "B"];
const wanted = ref<Side>("A");
/** the one on its way: a new round always starts with A */
const going = computed(() =>
  !props.test.switching ? null : props.test.side ? wanted.value : "A",
);
const canChoose = computed(
  () => !props.test.switching && props.test.heard.A && props.test.heard.B,
);
// not switched off with `disabled` while waiting: the keyboard would lose its place every time
function listen(side: Side) {
  if (props.test.switching) return;
  wanted.value = side;
  void props.test.listen(side);
}
function status(side: Side): string {
  if (going.value === side) return $t("equalizer.taste.switching");
  if (props.test.side === side && props.test.playing)
    return $t("equalizer.taste.playing");
  return props.test.heard[side]
    ? $t("equalizer.taste.heard")
    : $t("equalizer.taste.tap");
}
</script>
