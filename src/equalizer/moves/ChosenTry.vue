<template>
  <section
    v-if="moves.chosen"
    class="flex flex-col gap-3 rounded-md border p-3 text-sm"
  >
    <div>
      <p class="m-0 font-semibold">
        {{ $t("equalizer.moves.chosen", [moves.chosen.try.n]) }}
        <span v-if="moves.chosen.try.note" class="font-normal">
          · {{ moves.chosen.try.note }}</span
        >
      </p>
      <p
        v-if="elsewhere"
        class="m-0 mt-1 flex gap-1.5 text-amber-600 dark:text-amber-400"
      >
        <TriangleAlert class="mt-0.5 size-4 shrink-0" />
        {{ $t("equalizer.moves.put_back", [moves.chosen.try.n]) }}
      </p>
      <p v-else class="m-0 mt-1 text-muted-foreground">
        {{ $t("equalizer.moves.stands_there") }}
      </p>
    </div>
    <label v-if="moved" class="flex items-start gap-3">
      <Switch v-model="moves.chosen.setApart" class="mt-0.5" />
      <span>
        {{ $t("equalizer.moves.set_apart") }}
        <span class="block text-xs text-muted-foreground">{{
          $t("equalizer.moves.set_apart_help")
        }}</span>
      </span>
    </label>
  </section>
</template>

<script setup lang="ts">
import { Switch } from "@/components/ui/switch";
import { $t } from "@/plugins/i18n";
import { TriangleAlert } from "@lucide/vue";
import { computed } from "vue";
import type { MovesFlow } from "./useMoves";

const moves = defineModel<MovesFlow>("moves", { required: true });

/** the speaker was moved on after the chosen try */
const elsewhere = computed(
  () => moves.value.chosen?.try.place !== moves.value.moves.now,
);
/** away from where the room's versions were made, when it was chosen: "use" changes that */
const moved = !!moves.value.chosen?.setApart;
</script>
