<template>
  <!-- only while the player is in a group: opens the volume of every speaker,
       as a popout over the bar on a wide screen and a bottom sheet on a phone -->
  <template v-if="group">
    <Sheet v-if="store.mobileLayout" v-model:open="open">
      <SheetTrigger as-child>
        <button v-bind="triggerAttrs" :class="triggerClass">
          <SlidersVertical :class="iconClass" :stroke-width="2" />
          <span v-if="variant === 'pill'">{{ pillLabel }}</span>
        </button>
      </SheetTrigger>
      <SheetContent
        data-player-panel
        side="bottom"
        :show-close="false"
        class="sp-group-volume-sheet gap-0 rounded-t-2xl p-0"
        @open-auto-focus.prevent
      >
        <PanelDragHandle @dismiss="open = false" />
        <SheetTitle class="sr-only">{{
          $t("spotify.group_volume")
        }}</SheetTitle>
        <SheetDescription class="sr-only">{{ groupName }}</SheetDescription>
        <SpotifyGroupVolumePanel :player="player" />
      </SheetContent>
    </Sheet>

    <Popover v-else v-model:open="open">
      <PopoverTrigger as-child>
        <button v-bind="triggerAttrs" :class="triggerClass">
          <SlidersVertical :class="iconClass" :stroke-width="2" />
          <span v-if="variant === 'pill'">{{ pillLabel }}</span>
        </button>
      </PopoverTrigger>
      <PopoverContent
        data-player-panel
        side="top"
        align="end"
        :side-offset="PLAYER_BAR_POPOUT_GAP"
        :collision-padding="PLAYER_BAR_POPOUT_COLLISION_PADDING"
        class="player-bar-popout sp-group-volume-popover flex w-[360px] flex-col overflow-hidden p-0 pt-3"
        @open-auto-focus.prevent
      >
        <SpotifyGroupVolumePanel :player="player" :allow-wheel="true" />
      </PopoverContent>
    </Popover>
  </template>
</template>

<script setup lang="ts">
import PanelDragHandle from "@/components/PanelDragHandle.vue";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import {
  PLAYER_BAR_POPOUT_COLLISION_PADDING,
  PLAYER_BAR_POPOUT_GAP,
} from "@/helpers/player_bar";
import { getPlayerDisplayName } from "@/helpers/players";
import { api } from "@/plugins/api";
import type { Player } from "@/plugins/api/interfaces";
import { $t } from "@/plugins/i18n";
import { store } from "@/plugins/store";
import { SlidersVertical } from "@lucide/vue";
import { computed, ref, watch } from "vue";
import { groupVolumeMembers, resolveVolumeGroup } from "./groupVolume";
import SpotifyGroupVolumePanel from "./SpotifyGroupVolumePanel.vue";

const props = withDefaults(
  defineProps<{
    player: Player;
    /** icon: a round button in the player bar; pill: a labelled chip */
    variant?: "icon" | "pill";
  }>(),
  { variant: "icon" },
);

const open = ref(false);
const group = computed(() => resolveVolumeGroup(props.player, api.players));
const groupName = computed(() =>
  group.value ? getPlayerDisplayName(group.value) : "",
);
const speakerCount = computed(() =>
  group.value ? groupVolumeMembers(group.value, api.players).length : 0,
);
const pillLabel = computed(
  () => `${$t("spotify.group_volume")} (${speakerCount.value})`,
);

// the panel goes with the group: nothing is left open once it is split up
watch(group, (value) => {
  if (!value) open.value = false;
});

const triggerAttrs = computed(() => ({
  type: "button" as const,
  "data-sp-group-volume-trigger": "",
  "aria-label": `${$t("spotify.group_volume")}: ${groupName.value}`,
  "aria-expanded": open.value,
  "aria-haspopup": "dialog" as const,
  title: $t("spotify.group_volume"),
}));
const triggerClass = computed(() => [
  props.variant === "pill" ? "sp-group-volume-pill" : "sp-group-volume-icon",
  { "sp-active": open.value },
]);
const iconClass = computed(() =>
  props.variant === "pill" ? "size-4 shrink-0" : "size-5",
);
</script>

<style scoped>
.sp-group-volume-icon {
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  flex: 0 0 32px;
  border-radius: 999px;
  color: var(--muted-foreground);
}
.sp-group-volume-icon:hover {
  color: var(--foreground);
}
.sp-group-volume-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 36px;
  max-width: 100%;
  padding: 0 14px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.1);
  font-size: 13px;
  font-weight: 700;
  touch-action: manipulation;
}
.sp-group-volume-pill:active {
  background: rgba(255, 255, 255, 0.2);
}
:root:not(.dark) .sp-group-volume-pill {
  background: rgba(0, 0, 0, 0.07);
}
.sp-group-volume-icon.sp-active,
.sp-group-volume-pill.sp-active {
  color: var(--sp-accent, #1ed760);
}
</style>

<style>
/* the paired classes outweigh the equally-!important utilities the sheet and
   popover carry: a sheet grows with the group up to most of the screen and
   keeps clear of the home indicator */
.sp-group-volume-sheet.sp-group-volume-sheet {
  max-height: calc(88dvh - var(--device-inset-top, 0px));
  padding-bottom: calc(12px + var(--device-inset-bottom, 0px)) !important;
}
.player-bar-popout.sp-group-volume-popover {
  max-height: min(
    560px,
    var(--reka-popover-content-available-height, 560px)
  ) !important;
}
</style>
