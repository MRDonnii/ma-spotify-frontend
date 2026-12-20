<template>
  <div class="flex flex-col gap-4 border-t pt-5">
    <div>
      <h3 class="m-0 text-base font-bold">{{ $t("equalizer.evening.by") }}</h3>
      <p class="m-0 text-sm text-muted-foreground">
        {{ $t("equalizer.evening.by_help") }}
      </p>
    </div>
    <div
      role="radiogroup"
      :aria-label="$t('equalizer.evening.by')"
      class="grid gap-2 @xl:grid-cols-2"
    >
      <button
        v-for="by in ['app', 'ha'] as const"
        :key="by"
        type="button"
        role="radio"
        :aria-checked="state.by === by"
        class="flex min-h-11 items-start gap-3 rounded-md border p-3 text-left text-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
        :class="
          state.by === by ? 'border-primary bg-primary/10' : 'hover:bg-muted/50'
        "
        @click="choose(by)"
      >
        <component
          :is="by === 'app' ? Smartphone : House"
          class="mt-0.5 size-5 shrink-0"
          :class="state.by === by ? 'text-primary' : 'text-muted-foreground'"
        />
        <span class="min-w-0">
          <span class="block font-semibold">
            {{ $t(`equalizer.evening.by_${by}`) }}
            <span v-if="state.by === by" class="font-normal text-primary"
              >· {{ $t("equalizer.evening.by_active") }}</span
            >
          </span>
          <span class="block text-xs text-muted-foreground">{{
            $t(`equalizer.evening.by_${by}_help`)
          }}</span>
        </span>
      </button>
    </div>
    <p
      v-if="state.by === 'app' && state.plans.some((p) => p.on)"
      class="m-0 flex gap-2 rounded-md bg-amber-500/10 p-3 text-sm"
    >
      <TriangleAlert
        class="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400"
      />
      {{ $t("equalizer.evening.app_warning") }}
    </p>
    <EveningHomeAssistant v-if="state.by === 'ha'" :speakers="speakers" />
  </div>
</template>

<script setup lang="ts">
// Who makes the planned changes, said plainly: a page cannot run a plan while it is closed.
// Claude AI, 2026-12-20.
import type { Player } from "@/plugins/api/interfaces";
import { $t } from "@/plugins/i18n";
import { House, Smartphone, TriangleAlert } from "@lucide/vue";
import EveningHomeAssistant from "./EveningHomeAssistant.vue";
import type { RunBy } from "./state";
import { eveningState as state, updateEvening } from "./store";

defineProps<{ speakers: Player[] }>();
const choose = (by: RunBy) =>
  void (state.value.by !== by && updateEvening((s) => ({ ...s, by })));
</script>
