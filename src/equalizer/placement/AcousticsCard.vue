<template>
  <section
    class="flex flex-col gap-3 rounded-lg border bg-card p-4 max-[600px]:p-3"
  >
    <div>
      <h2 class="m-0 flex flex-wrap items-center gap-2 text-lg font-bold">
        {{ pt("sound.title") }}
        <Badge variant="secondary">
          <Calculator class="size-3" />{{ pt("sound.calculated") }}
        </Badge>
      </h2>
      <p class="m-0 mt-0.5 text-sm text-muted-foreground">
        {{ pt("sound.help") }}
      </p>
    </div>
    <ul class="m-0 flex list-none flex-col divide-y divide-border p-0">
      <li
        v-for="r in rows"
        :key="r.id"
        class="grid grid-cols-[64px_1fr] items-start gap-x-3 py-2.5"
      >
        <span class="text-base font-bold tabular-nums">{{ r.hz }} Hz</span>
        <div class="min-w-0 text-sm">
          <p class="m-0 flex items-start gap-1.5 font-medium">
            <component
              :is="r.icon"
              class="mt-0.5 size-4 shrink-0"
              :class="r.tone"
            />
            {{ r.title }}
          </p>
          <p class="m-0 text-xs text-muted-foreground">{{ r.why }}</p>
          <p
            v-if="r.found"
            class="m-0 mt-1 inline-flex items-start gap-1.5 rounded-md bg-primary/10 px-2 py-1 text-xs"
          >
            <AudioLines class="mt-px size-3.5 shrink-0 text-primary" />
            {{ r.found }}
          </p>
        </div>
      </li>
    </ul>
    <p v-if="alike" class="m-0 flex gap-2 text-sm">
      <TriangleAlert class="mt-0.5 size-4 shrink-0 text-amber-600" />
      {{
        pt(
          "sound.alike",
          alike.map((d) => pt(`sound.${d}`)),
        )
      }}
    </p>
    <p v-if="baffle" class="m-0 flex gap-2 text-sm">
      <Waves class="mt-0.5 size-4 shrink-0 text-primary" />
      {{ pt("sound.baffle", [baffle, Math.round(speaker.width)]) }}
    </p>
    <p class="m-0 text-xs text-muted-foreground">
      {{ pt(measurement ? "sound.held_against" : "sound.no_measurement") }}
      {{ pt(layout.room.height ? "sound.estimate" : "sound.estimate_height") }}
    </p>
  </section>
</template>

<script setup lang="ts">
// Where the room itself makes the bass boom or go missing: calculated, and held against the
// room's measurement when it has one. Claude AI, 2026-12-20.
import { Badge } from "@/components/ui/badge";
import {
  AudioLines,
  Calculator,
  CircleDashed,
  TriangleAlert,
  VolumeX,
  Waves,
} from "@lucide/vue";
import { computed } from "vue";
import { RESPONSE_FREQS } from "../measure/analysis";
import { correctedDb } from "../measure/micProfile";
import { useRooms } from "../rooms/useRooms";
import {
  alikeDirections,
  baffleBassHz,
  bassFeatures,
  cancellationInMeasurement,
  modeInMeasurement,
  rearCancellation,
  roomModes,
  type Feature,
  type ModeEffect,
} from "./acoustics";
import type { Layout } from "./layout";
import type { Speaker } from "./resolve";
import { pt } from "./text";

const props = defineProps<{
  playerId: string;
  layout: Layout;
  speaker: Speaker;
}>();

const rooms = useRooms();
/** the room's latest measurement, from where the speaker stands now */
const measurement = computed(() =>
  rooms
    .room(props.playerId)
    .measurements.filter((m) => !m.archived)
    .sort((a, b) => b.date.localeCompare(a.date))
    .at(0),
);
const features = computed(() =>
  measurement.value
    ? bassFeatures(
        RESPONSE_FREQS,
        correctedDb(measurement.value, rooms.state.value.mics),
        measurement.value.trusted,
      )
    : [],
);
const foundText = (f: Feature | null) =>
  f &&
  pt(f.db > 0 ? "sound.found_peak" : "sound.found_dip", [
    f.hz,
    Math.abs(f.db).toFixed(0),
  ]);

/** above this a hole from the wall is narrow, and the bass is not what it takes */
const BASS_HZ = 300;
const MOST = 6;
const LOOKS: Record<ModeEffect, { icon: typeof Waves; tone: string }> = {
  boom: { icon: Waves, tone: "text-amber-600 dark:text-amber-400" },
  missing: { icon: VolumeX, tone: "text-sky-600 dark:text-sky-400" },
  some: { icon: CircleDashed, tone: "text-muted-foreground" },
  silent: { icon: CircleDashed, tone: "text-muted-foreground" },
};
const rows = computed(() => {
  const cancel = rearCancellation(props.layout, props.speaker);
  const modes = roomModes(props.layout, props.speaker.lowestHz)
    .slice(0, MOST)
    .map((m) => ({
      id: `${m.direction}-${m.n}`,
      hz: m.hz,
      title: pt(`sound.${m.effect}`),
      why: pt(`sound.from_${m.direction}`),
      found: foundText(modeInMeasurement(m, features.value)),
      ...LOOKS[m.effect],
    }));
  const high = cancel > BASS_HZ;
  return [
    ...modes,
    {
      id: "rear",
      hz: cancel,
      title: pt(high ? "sound.rear_high" : "sound.missing"),
      why: pt("sound.from_rear"),
      found: high
        ? null
        : foundText(cancellationInMeasurement(cancel, features.value)),
      ...LOOKS[high ? "some" : "missing"],
    },
  ].sort((a, b) => a.hz - b.hz);
});
const alike = computed(() => alikeDirections(props.layout.room));
const baffle = computed(() =>
  props.speaker.type === "open-baffle"
    ? baffleBassHz(props.speaker.width)
    : null,
);
</script>
