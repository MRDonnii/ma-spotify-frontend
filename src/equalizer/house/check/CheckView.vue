<template>
  <section class="flex flex-col gap-4">
    <div>
      <h2 class="m-0 flex items-center gap-2 text-lg font-bold">
        <Stethoscope class="size-5 shrink-0 text-primary" />
        {{ $t("equalizer.house.check.title") }}
      </h2>
      <p class="m-0 mt-0.5 text-sm text-muted-foreground">
        {{ $t("equalizer.house.check.intro") }}
      </p>
    </div>
    <template v-if="check.rows.value.length">
      <p class="m-0 flex items-center gap-2 text-sm font-medium" role="status">
        <CircleCheck v-if="!needLook" class="size-4 text-green-600" />
        <TriangleAlert
          v-else
          class="size-4 text-amber-600 dark:text-amber-400"
        />
        {{ summary }}
      </p>
      <ul
        class="m-0 flex list-none flex-col divide-y divide-border rounded-lg border bg-card p-0"
      >
        <CheckRowView
          v-for="row in check.rows.value"
          :key="row.player.player_id"
          :row="row"
          :eq-text="check.eqText(row.player.player_id)"
          :evening="check.evening(row.player.player_id)"
          @refresh="check.load(row.player.player_id)"
        />
      </ul>
    </template>
    <p v-else class="m-0 text-sm text-muted-foreground">
      {{ $t("equalizer.house.check.empty") }}
    </p>
    <CheckHomeAssistant :speaker-names="speakerNames" />
  </section>
</template>

<script setup lang="ts">
// The speaker check: every speaker, what is wrong with it and the button that puts it right.
// Claude AI, 2026-12-20.
import { $t } from "@/plugins/i18n";
import { CircleCheck, Stethoscope, TriangleAlert } from "@lucide/vue";
import { computed } from "vue";
import CheckHomeAssistant from "./CheckHomeAssistant.vue";
import CheckRowView from "./CheckRow.vue";
import { useCheck } from "./useCheck";

const check = useCheck();
const needLook = computed(
  () =>
    check.rows.value.filter(
      (r) => r.problems.length && r.problems[0].kind !== "disabled",
    ).length,
);
const summary = computed(() => {
  const all = check.rows.value.length;
  return needLook.value
    ? $t("equalizer.house.check.need_look", [needLook.value, all])
    : $t("equalizer.house.check.all_ok", [all]);
});
const speakerNames = computed(() =>
  check.rows.value
    .filter((r) => r.player.enabled !== false)
    .map((r) => r.player.name),
);
</script>
