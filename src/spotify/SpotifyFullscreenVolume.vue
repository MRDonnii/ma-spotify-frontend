<template>
  <!-- a slider is hard to hit precisely with a thumb, so phones and tablets
       get a button on each side of it: tap for one step, hold to keep going -->
  <div class="flex w-full flex-col items-center gap-2">
    <div
      v-if="store.mobileLayout"
      class="flex w-full items-center gap-2"
      data-no-panel-drag
      @click.stop
    >
      <button
        v-for="side in SIDES"
        :key="side.direction"
        type="button"
        class="sp-volume-step"
        :class="side.direction > 0 ? 'order-3' : 'order-1'"
        :disabled="disabled"
        :aria-label="$t(side.label)"
        @pointerdown="startHold($event, side.direction)"
        @pointerup="stopHold"
        @pointercancel="stopHold"
        @pointerleave="stopHold"
        @contextmenu.prevent
        @click="onClick($event, side.direction)"
      >
        <component :is="side.icon" class="size-6" :stroke-width="2.2" />
      </button>
      <div class="order-2 min-w-0 flex-1">
        <PlayerVolume v-bind="$attrs" :player="player" :enable-popout="false" />
      </div>
    </div>
    <PlayerVolume
      v-else
      v-bind="$attrs"
      :player="player"
      :enable-popout="false"
    />
    <!-- in a group, every speaker's own volume is one tap away; the hidden
       tap-the-slider popout is off, so a tap on the slider sets the volume -->
    <SpotifyGroupVolumeButton :player="player" variant="pill" />
  </div>
</template>

<script setup lang="ts">
import PlayerVolume from "@/layouts/default/PlayerOSD/PlayerVolume.vue";
import { api } from "@/plugins/api";
import {
  PlayerFeature,
  PlayerType,
  type Player,
} from "@/plugins/api/interfaces";
import { store } from "@/plugins/store";
import { Minus, Plus } from "@lucide/vue";
import SpotifyGroupVolumeButton from "./SpotifyGroupVolumeButton.vue";
import { computed, onBeforeUnmount, watch } from "vue";
import {
  createVolumeStepper,
  HOLD_DELAY_MS,
  HOLD_INTERVAL_MS,
  HOLD_MAX_STEPS,
} from "./volumeStepper";

defineOptions({ inheritAttrs: false });

type Direction = 1 | -1;
const SIDES = [
  { direction: -1 as Direction, icon: Minus, label: "tooltip.volume_down" },
  { direction: 1 as Direction, icon: Plus, label: "tooltip.volume_up" },
];

const props = defineProps<{ player: Player }>();

// a group is stepped as one, like the slider between the buttons
const isGroup = computed(() =>
  props.player.type === PlayerType.GROUP
    ? props.player.group_members.length > 0
    : props.player.group_members.some((id) => id !== props.player.player_id),
);
const disabled = computed(
  () =>
    !props.player.available ||
    props.player.powered === false ||
    !props.player.supported_features.includes(PlayerFeature.VOLUME_SET) ||
    (isGroup.value
      ? props.player.group_volume_muted === true
      : props.player.volume_muted === true),
);

const step = createVolumeStepper(
  () =>
    (isGroup.value ? props.player.group_volume : props.player.volume_level) ??
    0,
  (volume) =>
    isGroup.value
      ? void api.playerCommandGroupVolume(props.player.player_id, volume)
      : void api.playerCommandVolumeSet(props.player.player_id, volume),
);

let holdTimer: ReturnType<typeof setTimeout> | undefined;
function startHold(event: PointerEvent, direction: Direction) {
  if (disabled.value || event.button !== 0) return;
  stopHold();
  step(direction);
  // a release the page never hears about must not run an amplifier to the top:
  // one hold is limited, and it ends when the app loses the screen
  window.addEventListener("pointerup", stopHold, { once: true });
  window.addEventListener("blur", stopHold, { once: true });
  document.addEventListener("visibilitychange", stopHold, { once: true });
  let steps = 0;
  const repeat = () => {
    if (disabled.value || ++steps > HOLD_MAX_STEPS) return;
    step(direction);
    holdTimer = setTimeout(repeat, HOLD_INTERVAL_MS);
  };
  holdTimer = setTimeout(repeat, HOLD_DELAY_MS);
}
function stopHold() {
  clearTimeout(holdTimer);
  window.removeEventListener("pointerup", stopHold);
  window.removeEventListener("blur", stopHold);
  document.removeEventListener("visibilitychange", stopHold);
}
// the pointer already stepped; only a keyboard or screen reader click is left
function onClick(event: MouseEvent, direction: Direction) {
  if (event.detail === 0) step(direction);
}
watch([() => props.player.player_id, isGroup], () => {
  stopHold();
  step.reset();
});
onBeforeUnmount(stopHold);
</script>

<style scoped>
.sp-volume-step {
  display: grid;
  flex: 0 0 48px;
  place-items: center;
  width: 48px;
  height: 48px;
  border-radius: 999px;
  background: color-mix(in srgb, currentColor 12%, transparent);
  color: inherit;
  touch-action: manipulation;
  user-select: none;
  -webkit-user-select: none;
  -webkit-touch-callout: none;
}
.sp-volume-step:active {
  background: color-mix(in srgb, currentColor 28%, transparent);
}
.sp-volume-step:disabled {
  opacity: 0.35;
}
</style>
