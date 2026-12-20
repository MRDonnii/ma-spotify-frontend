<template>
  <section
    id="evening"
    ref="root"
    class="flex scroll-mt-4 flex-col gap-5 rounded-lg border bg-card p-4"
  >
    <div>
      <h2 class="m-0 flex items-center gap-2 text-lg font-bold">
        <MoonStar class="size-5 text-primary" />
        {{ $t("equalizer.evening.title") }}
      </h2>
      <p class="m-0 mt-0.5 text-sm text-muted-foreground">
        {{ $t("equalizer.evening.help") }}
      </p>
    </div>
    <p v-if="!canWrite" class="m-0 text-sm text-muted-foreground">
      {{ $t("equalizer.no_permission") }}
    </p>
    <template v-else>
      <div class="flex flex-col gap-1">
        <p class="m-0 text-xs text-muted-foreground">
          {{ $t("equalizer.evening.now_help") }}
        </p>
        <ul class="m-0 grid list-none gap-x-8 p-0 @2xl:grid-cols-2">
          <EveningSpeaker
            v-for="p in speakers"
            :key="p.player_id"
            :player="p"
          />
        </ul>
      </div>
      <div class="flex flex-col gap-3">
        <EveningFold
          v-model:open="soundOpen"
          :title="$t('equalizer.evening.sound')"
          :summary="soundSummary"
        >
          <EveningSoundEditor :speakers="speakers" />
        </EveningFold>
        <EveningFold
          v-model:open="planOpen"
          :title="$t('equalizer.evening.plan')"
          :summary="planSummary"
        >
          <EveningPlans :speakers="speakers" />
          <EveningRunBy :speakers="speakers" />
        </EveningFold>
      </div>
    </template>
  </section>
</template>

<script setup lang="ts">
// Evening mode on the Equalizer's general page: on and off per speaker, how it sounds, when it
// runs, and who makes it run. Claude AI, 2026-12-20.
import type { Player } from "@/plugins/api/interfaces";
import { Scope } from "@/plugins/api/interfaces";
import { authManager } from "@/plugins/auth";
import { $t } from "@/plugins/i18n";
import { MoonStar } from "@lucide/vue";
import { computed, nextTick, onMounted, ref } from "vue";
import { useRoute } from "vue-router";
import EveningFold from "./EveningFold.vue";
import EveningPlans from "./EveningPlans.vue";
import EveningRunBy from "./EveningRunBy.vue";
import EveningSoundEditor from "./EveningSoundEditor.vue";
import EveningSpeaker from "./EveningSpeaker.vue";
import { eveningState as state } from "./store";

defineProps<{ speakers: Player[] }>();
const canWrite = computed(() =>
  authManager.hasScope(Scope.CONFIG_PLAYERS_WRITE),
);

const soundOpen = ref(false);
const planOpen = ref(false);
const soundSummary = computed(() => {
  const { sound, own } = state.value;
  return [
    $t(`equalizer.evening.strength_${sound.strength}`),
    sound.maxVolume === null
      ? ""
      : $t("equalizer.evening.sum_volume", [sound.maxVolume]),
    Object.keys(own).length
      ? $t("equalizer.evening.sum_own", [Object.keys(own).length])
      : "",
  ]
    .filter(Boolean)
    .join(" · ");
});
/** a plan is never mentioned without what it takes for it to run */
const planSummary = computed(() => {
  const active = state.value.plans.filter((p) => p.on);
  if (!active.length) return $t("equalizer.evening.sum_no_plan");
  const times =
    active.length === 1
      ? $t("equalizer.evening.sum_times", [active[0].from, active[0].to])
      : $t("equalizer.evening.sum_plans", [active.length]);
  return `${times} · ${$t(`equalizer.evening.sum_by_${state.value.by}`)}`;
});

const root = ref<HTMLElement>();
const route = useRoute();
onMounted(async () => {
  if (route?.hash !== "#evening") return;
  planOpen.value = true;
  await nextTick();
  root.value?.scrollIntoView({ block: "start" });
});
</script>
