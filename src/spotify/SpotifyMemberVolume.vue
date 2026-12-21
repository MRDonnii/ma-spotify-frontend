<template>
  <!-- the own volume of a speaker ticked in a group picker: it shows the moment
       the box is ticked (the picker updates the group at once and the server
       confirms it), so a speaker can be levelled while it is added -->
  <div
    v-if="hasVolume"
    class="sp-member-volume pr-2 pb-1 pl-[38px]"
    data-sp-member-volume
    data-no-panel-drag
    @click.stop
  >
    <PlayerVolume
      :player="player"
      :icon-size="18"
      :expand-on-touch="store.mobileLayout"
      width="100%"
    />
  </div>
</template>

<script setup lang="ts">
import PlayerVolume from "@/layouts/default/PlayerOSD/PlayerVolume.vue";
import { type Player, PLAYER_CONTROL_NONE } from "@/plugins/api/interfaces";
import { store } from "@/plugins/store";
import { computed } from "vue";

const props = defineProps<{ player: Player }>();

const hasVolume = computed(
  () =>
    props.player.available &&
    props.player.powered !== false &&
    props.player.volume_control !== PLAYER_CONTROL_NONE,
);
</script>
