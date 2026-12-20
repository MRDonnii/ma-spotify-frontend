<template>
  <div class="flex flex-col gap-6">
    <!-- the thing in hand -->
    <section
      v-if="thing || opening"
      class="flex flex-col gap-3 rounded-lg border border-primary/60 bg-card p-4 max-[600px]:p-3"
    >
      <div class="flex items-center justify-between gap-2">
        <h2 class="m-0 text-lg font-bold">
          {{ pt(`thing.${(thing ?? opening)!.kind}`) }}
        </h2>
        <Button
          variant="ghost"
          size="icon"
          :aria-label="pt('room.let_go')"
          @click="selected = null"
        >
          <X class="size-5" />
        </Button>
      </div>
      <div class="flex flex-wrap gap-2">
        <template v-if="thing && thing.kind !== 'curtains'">
          <Button variant="secondary" @click="emit('turn', thing.id, 90)">
            <RotateCw class="size-4" />{{ pt("room.turn") }}
          </Button>
          <Button
            variant="secondary"
            :aria-label="pt('room.turn_little')"
            @click="emit('turn', thing.id, TURN_STEP)"
          >
            <RotateCw class="size-4" />{{ TURN_STEP }}°
          </Button>
        </template>
        <Button
          v-if="thing?.kind === 'cornerSofa'"
          variant="secondary"
          @click="setThing({ side: thing.side === 'right' ? 'left' : 'right' })"
        >
          <FlipHorizontal2 class="size-4" />{{ pt("room.flip") }}
        </Button>
        <Button
          v-if="thing"
          variant="secondary"
          @click="emit('copy', thing.id)"
        >
          <Copy class="size-4" />{{ pt("room.copy") }}
        </Button>
        <Button
          variant="secondary"
          @click="emit('remove', (thing ?? opening)!.id)"
        >
          <Trash2 class="size-4" />{{ pt("room.remove") }}
        </Button>
      </div>
      <NumberStepper
        :label="pt('room.width')"
        :model-value="Math.round((thing ?? opening)!.width * 100)"
        :min="10"
        :max="600"
        :step="10"
        @change="$event && setWidth($event / 100)"
      />
      <NumberStepper
        v-if="thing && thing.kind !== 'curtains'"
        :label="pt('room.depth')"
        :model-value="Math.round(thing.depth * 100)"
        :min="10"
        :max="600"
        :step="10"
        @change="$event && setThing({ depth: $event / 100 })"
      />
      <div v-if="places.length" class="flex flex-col gap-2">
        <span class="text-sm font-semibold">{{ pt("room.main_seat") }}</span>
        <div class="flex flex-wrap gap-1.5">
          <Button
            v-for="p in places"
            :key="p.id"
            size="sm"
            class="rounded-full"
            :variant="p.id === data.mainPlace ? 'default' : 'outline'"
            :aria-pressed="p.id === data.mainPlace"
            @click="sit(p.id)"
          >
            <Star v-if="p.id === data.mainPlace" class="size-3.5" />
            {{ placeName(p) }}
          </Button>
        </div>
      </div>
    </section>
    <p
      v-else-if="data.furniture.length || data.openings.length"
      class="m-0 text-sm text-muted-foreground"
    >
      {{ pt("room.tap") }}
    </p>

    <section
      class="flex flex-col gap-4 rounded-lg border bg-card p-4 max-[600px]:p-3"
    >
      <div>
        <h2 class="m-0 text-lg font-bold">{{ pt("room.title") }}</h2>
        <p class="m-0 mt-0.5 text-sm text-muted-foreground">
          {{ pt("room.help") }}
        </p>
      </div>
      <div class="flex flex-col gap-1.5">
        <h3 class="m-0 text-sm font-semibold">{{ pt("room.add") }}</h3>
        <div class="flex flex-wrap gap-1.5">
          <Button
            v-for="k in [...FURNITURE_KINDS, ...OPENING_KINDS]"
            :key="k"
            variant="outline"
            size="sm"
            :disabled="full"
            @click="emit('add', k)"
          >
            <Plus class="size-3.5" />{{ pt(`thing.${k}`) }}
          </Button>
        </div>
      </div>
      <div class="flex flex-col gap-1.5">
        <h3 class="m-0 text-sm font-semibold">{{ pt("room.start") }}</h3>
        <p class="m-0 text-xs text-muted-foreground">
          {{ pt("room.start_help") }}
        </p>
        <div class="flex flex-wrap gap-1.5">
          <Button
            v-for="k in ROOM_STARTS"
            :key="k"
            variant="outline"
            size="sm"
            @click="emit('start', k)"
          >
            {{ pt(`start.${k}`) }}
          </Button>
        </div>
      </div>
      <h3 class="m-0 text-sm font-semibold">{{ pt("size.title") }}</h3>
      <RoomSize
        :room="data.layout.room"
        @change="(room) => emit('change', (p) => withRoomSize(p, room))"
      />
    </section>

    <SurfacesCard
      :data="data"
      :plan="plan"
      :advice="advice"
      @change="(s) => emit('change', (p) => ({ ...p, surfaces: s }))"
    />
  </div>
</template>

<script setup lang="ts">
import { Button } from "@/components/ui/button";
import {
  Copy,
  FlipHorizontal2,
  Plus,
  RotateCw,
  Star,
  Trash2,
  X,
} from "@lucide/vue";
import { computed } from "vue";
import type { Advice } from "../roomplan/advice";
import type {
  Furniture,
  FurnitureKind,
  Opening,
  RoomPlan,
} from "../roomplan/types";
import {
  FURNITURE_KINDS,
  MAX_THINGS,
  OPENING_KINDS,
  placesIn,
  ROOM_STARTS,
  TURN_STEP,
  type RoomStart,
} from "./furniture";
import NumberStepper from "./NumberStepper.vue";
import { placeName } from "./places";
import { withRoomSize, type Placement } from "./placementData";
import RoomSize from "./RoomSize.vue";
import SurfacesCard from "./SurfacesCard.vue";
import { pt } from "./text";

const props = defineProps<{
  data: Placement;
  plan: RoomPlan;
  advice: Advice[];
}>();
const emit = defineEmits<{
  change: [how: (p: Placement) => Placement];
  add: [kind: FurnitureKind | Opening["kind"]];
  start: [room: RoomStart];
  turn: [id: string, degrees: number];
  copy: [id: string];
  remove: [id: string];
}>();
const selected = defineModel<string | null>("selected", { required: true });

const thing = computed(() =>
  props.data.furniture.find((f) => f.id === selected.value),
);
const opening = computed(() =>
  props.data.openings.find((o) => o.id === selected.value),
);
const places = computed(() => (thing.value ? placesIn(thing.value) : []));
const full = computed(
  () => props.data.furniture.length + props.data.openings.length >= MAX_THINGS,
);

const setThing = (to: Partial<Furniture>) =>
  emit("change", (p) => ({
    ...p,
    furniture: p.furniture.map((f) =>
      f.id === selected.value ? { ...f, ...to } : f,
    ),
  }));
const setWidth = (width: number) =>
  thing.value
    ? setThing({ width })
    : emit("change", (p) => ({
        ...p,
        openings: p.openings.map((o) =>
          o.id === selected.value ? { ...o, width } : o,
        ),
      }));
const sit = (mainPlace: string) =>
  emit("change", (p) => ({ ...p, mainPlace, everywhere: false }));
</script>
