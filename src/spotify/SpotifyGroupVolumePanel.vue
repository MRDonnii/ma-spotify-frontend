<template>
  <!-- Volume per speaker: the whole group on top (it moves every speaker,
       keeping their balance, as the server does), then one row per speaker
       with its own mute button, slider and level -->
  <div class="sp-group-volume flex min-h-0 flex-col" data-sp-group-volume>
    <div data-panel-drag-region class="px-4 pt-1 pb-2">
      <p class="text-base font-bold">{{ $t("spotify.group_volume") }}</p>
      <p class="text-muted-foreground truncate text-xs">
        {{ subtitle }}
      </p>
    </div>

    <div
      class="player-volume-scroller min-h-0 flex-1 overflow-y-auto px-3 pb-4"
    >
      <section
        v-if="group"
        class="sp-group-volume-all rounded-lg px-3 pt-2 pb-1"
        data-sp-group-volume-all
      >
        <p class="flex items-center gap-2 text-sm font-bold">
          <Speaker class="text-primary size-[18px] shrink-0" />
          {{ $t("spotify.group_volume_all") }}
        </p>
        <PlayerVolume
          :player="group"
          :prefer-group-volume="true"
          :enable-popout="false"
          :allow-wheel="allowWheel"
          :expand-on-touch="expandOnTouch"
          width="100%"
        />
      </section>

      <ul class="mt-2 space-y-1" :aria-label="$t('spotify.group_volume')">
        <li
          v-for="member in members"
          :key="member.player_id"
          class="sp-group-volume-row rounded-lg px-3 pt-2 pb-1"
          :class="{ 'opacity-50': member.powered === false }"
          :data-player-id="member.player_id"
        >
          <p class="flex min-w-0 items-center gap-2">
            <PlayerIcon
              :icon="member.icon"
              :size="18"
              class="text-muted-foreground shrink-0"
            />
            <span class="truncate text-sm font-medium">
              {{ getPlayerDisplayName(member) }}
            </span>
          </p>
          <PlayerVolume
            :player="member"
            :allow-wheel="allowWheel"
            :expand-on-touch="expandOnTouch"
            width="100%"
          />
        </li>
      </ul>
    </div>
  </div>
</template>

<script setup lang="ts">
import PlayerIcon from "@/components/PlayerIcon.vue";
import { getPlayerDisplayName } from "@/helpers/players";
import PlayerVolume from "@/layouts/default/PlayerOSD/PlayerVolume.vue";
import { api } from "@/plugins/api";
import type { Player } from "@/plugins/api/interfaces";
import { $t } from "@/plugins/i18n";
import { store } from "@/plugins/store";
import { Speaker } from "@lucide/vue";
import { computed } from "vue";
import { groupVolumeMembers, resolveVolumeGroup } from "./groupVolume";

const props = withDefaults(
  defineProps<{
    player: Player;
    allowWheel?: boolean;
  }>(),
  { allowWheel: false },
);

// the group follows the server: a speaker added anywhere gets its row at once
const group = computed(() => resolveVolumeGroup(props.player, api.players));
const members = computed(() =>
  group.value ? groupVolumeMembers(group.value, api.players) : [props.player],
);
const subtitle = computed(() => {
  const owner = group.value ?? props.player;
  return `${getPlayerDisplayName(owner)} · ${$t(
    "spotify.group_volume_count",
    members.value.length,
    { named: { count: members.value.length } },
  )}`;
});

// a finger needs the fat rail and step buttons, a pointer does not
const expandOnTouch = computed(() => store.mobileLayout);
</script>

<style scoped>
.sp-group-volume-all {
  background: color-mix(in srgb, var(--sp-accent, #1ed760) 12%, transparent);
}
.sp-group-volume-all :deep([data-slot="slider-range"]) {
  background-color: var(--sp-accent, #1ed760) !important;
}
/* a tap would leave a touch screen's row lit, so only a pointer lights it */
@media (hover: hover) {
  .sp-group-volume-row:hover {
    background: var(--sp-highlight, rgba(255, 255, 255, 0.07));
  }
}
</style>
