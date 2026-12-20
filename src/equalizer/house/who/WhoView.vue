<template>
  <section class="flex flex-col gap-4">
    <div>
      <h2 class="m-0 flex items-center gap-2 text-lg font-bold">
        <Users class="size-5 shrink-0 text-primary" />
        {{ $t("equalizer.house.who.title") }}
      </h2>
      <p class="m-0 mt-0.5 text-sm text-muted-foreground">
        {{ $t("equalizer.house.who.intro") }}
      </p>
    </div>
    <ul
      v-if="rooms.length"
      class="m-0 grid list-none grid-cols-1 gap-3 p-0 @[700px]:grid-cols-2 @[1100px]:grid-cols-3"
    >
      <WhoCard
        v-for="r in rooms"
        :key="r.player.player_id"
        :room="r"
        :other="someoneElse(r.player.player_id)"
        :selected="store.activePlayerId === r.player.player_id"
        @select="select(r.player)"
      />
    </ul>
    <p v-else class="m-0 text-sm text-muted-foreground">
      {{ $t("equalizer.house.who.empty") }}
    </p>
  </section>
</template>

<script setup lang="ts">
// "Who plays where": every room, what it plays and who started it, live. Claude AI, 2026-12-20.
import { api } from "@/plugins/api";
import type { Player } from "@/plugins/api/interfaces";
import { $t } from "@/plugins/i18n";
import { store } from "@/plugins/store";
import { Users } from "@lucide/vue";
import { computed } from "vue";
import { toast } from "vue-sonner";
import { someoneElse } from "../owner";
import { whoRooms } from "./rooms";
import WhoCard from "./WhoCard.vue";

const rooms = computed(() => whoRooms(api.players));

function select(player: Player) {
  store.activePlayerId = player.player_id;
  toast.success($t("equalizer.house.who.selected_toast", [player.name]));
}
</script>
