<template>
  <!-- the full-screen player's way to the equalizer of the room that plays -->
  <EveningMenu
    v-if="speaker && store.mobileLayout"
    :name="speaker.name"
    :on="evening.on.value"
    :eq-on="active"
    :switching="evening.switching.value"
    :note="note"
    @toggle="evening.toggle"
    @open="open"
    @settings="openEvening"
  />
  <TooltipProvider v-else-if="speaker" :delay-duration="200">
    <Tooltip>
      <TooltipTrigger as-child>
        <Button
          variant="overlay"
          :data-active="active || undefined"
          :aria-label="$t('equalizer.player_button', [speaker.name])"
          @click="open"
        >
          <SlidersVertical />
          <span>{{ $t("equalizer.player_button_short") }}</span>
        </Button>
      </TooltipTrigger>
      <TooltipContent side="bottom" class="z-[10001] max-w-[240px]">
        {{ $t("equalizer.player_button", [speaker.name]) }}
      </TooltipContent>
    </Tooltip>
  </TooltipProvider>
  <EveningButton
    v-if="speaker && !store.mobileLayout"
    :name="speaker.name"
    :on="evening.on.value"
    :switching="evening.switching.value"
    :note="note"
    @toggle="evening.toggle"
  />
  <!-- the house page: move what plays to another room, for everyone who may control players -->
  <MoveMusicButton />
</template>

<script setup lang="ts">
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { api } from "@/plugins/api";
import { EventType, Scope } from "@/plugins/api/interfaces";
import { authManager } from "@/plugins/auth";
import { $t } from "@/plugins/i18n";
import { store } from "@/plugins/store";
import { SlidersVertical } from "@lucide/vue";
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { useRouter } from "vue-router";
import EveningButton from "./evening/EveningButton.vue";
import EveningMenu from "./evening/EveningMenu.vue";
import MoveMusicButton from "./house/move/MoveMusicButton.vue";
import { useEvening } from "./evening/useEvening";
import { hasEq } from "./hasEq";
import { eqSpeaker, groupNote, roomPage } from "./speakers";

const router = useRouter();
// a player that follows another plays that one's sound: its leader's room is opened
const speaker = computed(() =>
  authManager.hasScope(Scope.CONFIG_PLAYERS_WRITE)
    ? eqSpeaker(store.activePlayer, api.players)
    : undefined,
);

const evening = useEvening(computed(() => speaker.value?.player_id));
const note = computed(() => (speaker.value ? groupNote(speaker.value) : null));

/** whether the speaker has an EQ on */
const active = ref(false);
async function read() {
  const id = speaker.value?.player_id;
  if (!id) return;
  try {
    const on = hasEq(await api.getDSPConfig(id));
    if (id === speaker.value?.player_id) active.value = on;
  } catch {
    active.value = false;
  }
}
watch(
  () => speaker.value?.player_id,
  () => {
    active.value = false;
    void read();
  },
  { immediate: true },
);
let unsubscribe: (() => void) | undefined;
onMounted(() => {
  unsubscribe = api.subscribe(
    EventType.PLAYER_DSP_CONFIG_UPDATED,
    (evt: { object_id?: string }) => {
      if (evt.object_id === speaker.value?.player_id) void read();
    },
  );
});
onBeforeUnmount(() => unsubscribe?.());

function open() {
  if (!speaker.value) return;
  store.showFullscreenPlayer = false;
  void router.push(roomPage(speaker.value.player_id));
}
function openEvening() {
  store.showFullscreenPlayer = false;
  void router.push({ name: "equalizer", hash: "#evening" });
}
</script>
