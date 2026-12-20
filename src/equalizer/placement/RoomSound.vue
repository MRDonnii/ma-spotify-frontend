<template>
  <section
    v-if="sound.messages.length"
    class="flex items-start gap-3 rounded-md bg-muted/50 p-3 text-sm"
  >
    <AudioWaveform class="mt-0.5 size-5 shrink-0 text-primary" />
    <div class="flex min-w-0 flex-col gap-1">
      <p
        v-for="(m, i) in sound.messages"
        :key="m.textKey"
        class="m-0"
        :class="i ? 'text-muted-foreground' : 'font-semibold'"
      >
        {{ $t(m.textKey, m.textArgs) }}
      </p>
    </div>
  </section>
</template>

<script setup lang="ts">
// How long the room rings, as measured, together with what is known of its surfaces. It is told
// and never used for the EQ. Claude AI, 2026-12-20.
import { $t, i18n } from "@/plugins/i18n";
import { AudioWaveform } from "@lucide/vue";
import { computed } from "vue";
import { roomSound } from "../roomplan/combine";
import { roomVolume } from "../roomplan/geometry";
import { surfaceVerdict } from "../roomplan/surfaces";
import type { RoomDecay } from "../rooms/roomData";
import { savedRoomPlan } from "./usePlacements";

const props = defineProps<{ playerId: string; decay: RoomDecay }>();

const sound = computed(() => {
  const plan = savedRoomPlan(props.playerId);
  const looks =
    plan &&
    surfaceVerdict({
      surfaces: plan.room.surfaces,
      room: plan.room,
      furniture: plan.furniture,
    });
  return roomSound({
    decay: props.decay,
    surfaces: looks?.hardness ? looks : null,
    volume: plan ? roomVolume(plan.room) : undefined,
    locale: i18n.global.locale.value,
  });
});
</script>
