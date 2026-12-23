<template>
  <div
    class="eq-root @container mx-auto flex w-full max-w-[1440px] flex-col px-7 pb-16 pt-[calc(24px+var(--device-inset-top))] max-[600px]:px-4"
  >
    <RoomPage v-if="playerId" :player-id="playerId" />
    <EqGeneral v-else />
  </div>
</template>

<script setup lang="ts">
// /equalizer is the general page, /equalizer/<player id> one room; a link with ?player=<id>
// works too. Claude AI, 2026-12-20.
import { computed } from "vue";
import { useRoute } from "vue-router";
import "./equalizer.css";
import { guardScrolling } from "./saving/scrollGuard";
import EqGeneral from "./EqGeneral.vue";
import RoomPage from "./rooms/RoomPage.vue";

guardScrolling();

const route = useRoute();
const playerId = computed(() =>
  [route.params.playerId, route.query.player].find(
    (id): id is string => typeof id === "string" && !!id,
  ),
);
</script>
