<template>
  <section class="flex flex-col gap-3 rounded-md border p-3">
    <h3 class="m-0 text-base font-bold">{{ $t("equalizer.moves.next") }}</h3>
    <p v-if="moves.suggestion" class="m-0 flex gap-2 text-sm">
      <Lightbulb class="mt-0.5 size-4 shrink-0 text-amber-500" />
      {{
        $t(
          `equalizer.moves.suggest_${moves.suggestion.kind}`,
          moves.suggestion.args,
        )
      }}
    </p>
    <label class="flex flex-col gap-1 text-sm">
      {{ $t("equalizer.moves.note") }}
      <Input
        :model-value="moves.note"
        :maxlength="NOTE_LENGTH"
        class="h-9"
        :placeholder="$t('equalizer.moves.note_hint')"
        @update:model-value="type(String($event))"
      />
    </label>
    <div class="flex flex-wrap gap-2">
      <Button
        v-for="chip in chips"
        :key="chip.text"
        :variant="moves.note === chip.text ? 'default' : 'outline'"
        size="sm"
        class="rounded-full"
        :aria-pressed="moves.note === chip.text"
        @click="write(chip.text, chip.at)"
        >{{ chip.text }}</Button
      >
    </div>
    <p class="m-0 text-xs text-muted-foreground">
      {{ $t("equalizer.moves.same_seat") }}
    </p>
  </section>
</template>

<script setup lang="ts">
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { $t } from "@/plugins/i18n";
import { Lightbulb } from "@lucide/vue";
import { computed } from "vue";
import { NOTE_LENGTH } from "./tries";
import type { MovesFlow } from "./useMoves";

const moves = defineModel<MovesFlow>("moves", { required: true });

interface Chip {
  text: string;
  /** the try whose place the speaker then stands in */
  at: string | null;
}
const chips = computed<Chip[]>(() => {
  const { standing, comparison } = moves.value;
  const best = comparison?.best;
  return [
    ...["closer", "away", "side", "turned"].map((key) => ({
      text: $t(`equalizer.moves.chip_${key}`),
      at: null,
    })),
    ...(best && best.place !== standing?.place
      ? [{ text: $t("equalizer.moves.chip_back", [best.n]), at: best.id }]
      : []),
    ...(standing
      ? [{ text: $t("equalizer.moves.chip_same"), at: standing.id }]
      : []),
  ];
});
function write(text: string, at: string | null) {
  moves.value.note = text;
  moves.value.at = at;
}
/** A text of one's own means it was moved, but "not moved, door open" does not. */
const type = (text: string) =>
  write(
    text,
    chips.value.find((chip) => chip.at && text.startsWith(chip.text))?.at ??
      null,
  );
</script>
