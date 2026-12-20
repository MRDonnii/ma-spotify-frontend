<template>
  <section class="flex flex-col gap-4 rounded-lg border bg-card p-4">
    <div class="flex flex-col gap-1">
      <h2 class="m-0 flex items-center gap-2 text-lg font-bold">
        <Gauge class="size-5 text-primary" />
        {{ $t("equalizer.house.limits.title") }}
      </h2>
      <p class="m-0 text-sm text-muted-foreground">
        {{ $t("equalizer.house.limits.help") }}
      </p>
    </div>
    <ul class="m-0 flex list-none flex-col gap-1.5 p-0 text-sm">
      <li class="flex gap-2">
        <Info class="mt-0.5 size-4 shrink-0 text-muted-foreground" />
        {{ $t("equalizer.evening.volume_rule") }}
      </li>
      <li class="flex gap-2">
        <Info class="mt-0.5 size-4 shrink-0 text-muted-foreground" />
        {{ $t("equalizer.house.limits.scaled") }}
      </li>
      <li class="flex gap-2">
        <Info class="mt-0.5 size-4 shrink-0 text-muted-foreground" />
        {{ $t("equalizer.house.limits.amplifier") }}
      </li>
    </ul>
    <p v-if="!canWrite" class="m-0 text-sm text-muted-foreground">
      {{ $t("equalizer.house.limits.read_only") }}
    </p>
    <p v-if="!speakers.length" class="m-0 text-sm text-muted-foreground">
      {{ $t("equalizer.house.limits.none") }}
    </p>
    <ul
      v-else
      class="m-0 grid list-none gap-x-8 p-0 @3xl:grid-cols-2"
      :aria-label="$t('equalizer.house.limits.title')"
    >
      <LimitRow
        v-for="p in speakers"
        :key="p.player_id"
        :player="p"
        :can-write="canWrite"
      />
    </ul>
  </section>
</template>

<script setup lang="ts">
// The highest volume per room: Music Assistant's own limit, with evening mode's lower one on
// top while it is on (evening/control.ts). Claude AI, 2026-12-20.
import { api } from "@/plugins/api";
import { Scope } from "@/plugins/api/interfaces";
import { authManager } from "@/plugins/auth";
import { Gauge, Info } from "@lucide/vue";
import { computed } from "vue";
import { eqCandidates } from "../../speakers";
import LimitRow from "./LimitRow.vue";

const canWrite = computed(() =>
  authManager.hasScope(Scope.CONFIG_PLAYERS_WRITE),
);
const speakers = computed(() => eqCandidates(Object.values(api.players)));
</script>
