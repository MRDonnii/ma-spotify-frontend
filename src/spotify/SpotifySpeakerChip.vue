<template>
  <button
    id="player-select-button"
    type="button"
    class="sp-chip sp-speaker-chip"
    :class="{ 'is-remote': isRemote, active: store.showPlayersMenu }"
    :aria-label="`${$t('tooltip.select_player')}: ${label}`"
    :aria-expanded="store.showPlayersMenu"
    aria-haspopup="dialog"
    data-tour="player_select"
    :title="label"
    @click="toggle"
  >
    <PlayerIcon
      :icon="store.activePlayer?.icon"
      :size="18"
      :stroke-width="1.8"
      class="size-[18px] shrink-0"
    />
    <span class="truncate">{{ label }}</span>
  </button>
</template>

<script setup lang="ts">
import PlayerIcon from "@/components/PlayerIcon.vue";
import { getPlayerName, isBuiltinPlayer } from "@/helpers/players";
import { $t } from "@/plugins/i18n";
import { store } from "@/plugins/store";
import { computed } from "vue";
import { dockedPanelAvailable, toggleSidePanel } from "./panel";

const MAX_NAME_LENGTH = 22;

const label = computed(() =>
  store.activePlayer
    ? getPlayerName(store.activePlayer, MAX_NAME_LENGTH)
    : $t("no_player"),
);

// like Spotify Connect, a speaker other than this device is shown in accent
const isRemote = computed(
  () => !!store.activePlayer && !isBuiltinPlayer(store.activePlayer),
);

function toggle() {
  if (dockedPanelAvailable.value) toggleSidePanel("players");
  else store.showPlayersMenu = !store.showPlayersMenu;
}
</script>

<style scoped>
.sp-speaker-chip {
  max-width: 220px;
  background: transparent;
  color: var(--muted-foreground);
  padding: 0 10px;
}
.sp-speaker-chip:hover {
  background: var(--sp-highlight);
  color: var(--foreground);
}
.sp-speaker-chip.is-remote {
  color: var(--sp-accent-text);
  background: color-mix(in srgb, var(--sp-accent) 14%, transparent);
}
.sp-speaker-chip.active {
  outline: 1px solid color-mix(in srgb, var(--sp-accent) 60%, transparent);
}
</style>
