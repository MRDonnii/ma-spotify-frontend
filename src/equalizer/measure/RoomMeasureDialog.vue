<template>
  <Dialog :open="open" @update:open="(v) => (v ? (open = v) : leave())">
    <DialogContent
      class="eq-touch eq-measure max-h-[92svh] overflow-y-auto sm:max-w-[720px] lg:max-w-[860px]"
      @interact-outside="(e) => flow.step === 'measure' && e.preventDefault()"
      @open-auto-focus="(event) => moving && focusDialog(event)"
    >
      <DialogHeader class="text-left">
        <DialogTitle class="flex items-center gap-2 pr-6">
          <AudioLines class="size-5 shrink-0 text-primary" />
          <span class="min-w-0 truncate">{{ title }}</span>
        </DialogTitle>
        <DialogDescription :class="{ 'sr-only': flow.step === 'measure' }">{{
          intro
        }}</DialogDescription>
      </DialogHeader>
      <MeasureStatus :flow="flow" />

      <CheckResult
        v-if="checking && checked && base"
        :before="base"
        :actual="checked.measurement"
        :dsp="checked.dsp"
        :mics="mics"
      >
        <template #actions>
          <Button variant="secondary" @click="again">{{
            $t("equalizer.measure.measure_again")
          }}</Button>
          <Button @click="open = false">{{ $t("close") }}</Button>
        </template>
      </CheckResult>
      <!-- before and after moving a speaker: the overview between the measurements -->
      <MovesPanel
        v-else-if="
          moving && !result && flow.step === 'setup' && !moves.preparing
        "
        v-model:moves="moves"
        :mics="mics"
        :room-name="roomName"
        :held="flow.held"
        @chosen="result = $event.measurement"
      />
      <MeasureResult
        v-else-if="!checking && result && flow.step === 'setup'"
        :key="result.id"
        :measurement="result"
        :mics="mics"
        :player-id="playerId"
        :room-name="roomName"
        :applying="applying"
        @apply="
          (model) => emit('apply', model, result!.id, moves.chosen ?? undefined)
        "
      >
        <template v-if="moves.chosen" #before>
          <ChosenTry v-model:moves="moves" />
        </template>
        <template #actions>
          <Button variant="ghost" @click="again">{{
            moving
              ? $t("equalizer.moves.overview")
              : $t("equalizer.measure.measure_afresh")
          }}</Button>
          <Button
            v-if="flow.canAdd"
            variant="secondary"
            :disabled="applying"
            @click="flow.addMore()"
          >
            <MapPinPlus class="size-4" />
            {{ $t("equalizer.measure.add_more") }}
          </Button>
        </template>
      </MeasureResult>
      <MeasureSetup
        v-else-if="flow.step === 'setup'"
        v-model:flow="flow"
        :player-id="playerId"
        :checking="checking"
        :active-version="activeVersion"
      />
      <MeasureRun
        v-else
        v-model:flow="flow"
        :player-id="playerId"
        :spots="spots"
      >
        <template v-if="$slots.spot" #spot="slot">
          <slot name="spot" v-bind="slot" />
        </template>
      </MeasureRun>
    </DialogContent>
  </Dialog>
  <AlertDialog v-model:open="leaving">
    <AlertDialogContent class="eq-touch">
      <AlertDialogHeader>
        <AlertDialogTitle>{{
          $t("equalizer.measure.leave_title")
        }}</AlertDialogTitle>
        <AlertDialogDescription>{{
          $t("equalizer.measure.leave_text")
        }}</AlertDialogDescription>
      </AlertDialogHeader>
      <AlertDialogFooter>
        <AlertDialogCancel>{{
          $t("equalizer.measure.leave_stay")
        }}</AlertDialogCancel>
        <AlertDialogAction @click="open = false">{{
          $t("equalizer.measure.leave")
        }}</AlertDialogAction>
      </AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>
</template>

<script setup lang="ts">
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { DSPConfig } from "@/plugins/api/interfaces";
import { $t } from "@/plugins/i18n";
import { AudioLines, MapPinPlus } from "@lucide/vue";
import { computed, ref, toRef, watch } from "vue";
import type { EqModel } from "../model";
import ChosenTry from "../moves/ChosenTry.vue";
import MovesPanel from "../moves/MovesPanel.vue";
import { useMoves, type ChosenTry as Chosen } from "../moves/useMoves";
import type { RoomMeasurement } from "../rooms/roomData";
import CheckResult from "./CheckResult.vue";
import MeasureResult from "./MeasureResult.vue";
import MeasureRun from "./MeasureRun.vue";
import MeasureSetup from "./MeasureSetup.vue";
import MeasureStatus from "./MeasureStatus.vue";
import type { MicProfile } from "./micProfile";
import type { Spot } from "./positions";
import { useMeasureFlow, type Measured } from "./useMeasureFlow";
import { useStepFocus } from "./useStepFocus";

const props = defineProps<{
  playerId: string;
  roomName: string;
  /** measure with the correction on, against `base` */
  checking: boolean;
  /** one measurement for each place the speaker is tried in (moves/) */
  moving?: boolean;
  base?: RoomMeasurement | null;
  /** a stored measurement to show instead of a new one */
  stored?: RoomMeasurement | null;
  mics: Record<string, MicProfile>;
  activeVersion?: number;
  applying: boolean;
  /** where to hold the microphone, in order (positions.ts); the number of places is in
   *  `positions`, for whoever makes them */
  spots?: Spot[];
}>();
defineSlots<{
  spot?: (slot: { index: number; spot: Spot | null }) => unknown;
}>();
const emit = defineEmits<{
  measured: [measurement: RoomMeasurement, dsp: DSPConfig | null];
  apply: [model: EqModel, measurementId: string, chosen?: Chosen];
  /** how many places are to be measured */
  positions: [count: number];
}>();
const open = defineModel<boolean>("open", { required: true });

const result = ref<RoomMeasurement | null>(null);
const checked = ref<Measured | null>(null);
const flow = ref(
  useMeasureFlow(
    toRef(props, "playerId"),
    toRef(props, "checking"),
    toRef(props, "mics"),
    (done) => {
      if (props.checking) {
        checked.value = done;
        return;
      }
      if (props.moving) {
        moves.value.add(done);
        return;
      }
      result.value = done.measurement;
      emit("measured", done.measurement, done.config);
    },
    toRef(props, "moving"),
  ),
);
const moves = ref(
  useMoves(toRef(props, "playerId"), toRef(props, "mics"), flow),
);
const title = computed(() =>
  props.checking
    ? $t("equalizer.check.title", [props.roomName])
    : props.moving
      ? $t("equalizer.moves.title", [props.roomName])
      : $t("equalizer.measure.title_room", [props.roomName]),
);
const intro = computed(() =>
  props.checking
    ? $t("equalizer.check.intro")
    : props.moving
      ? $t("equalizer.moves.intro")
      : $t("equalizer.measure.intro"),
);

watch(
  open,
  (isOpen) => {
    moves.value.open();
    if (!isOpen) {
      void flow.value.close();
      return;
    }
    result.value = props.stored ?? null;
    checked.value = null;
    void flow.value.open();
  },
  // made open: the speaker was gone for a while and the page shows it again
  { immediate: open.value },
);
const leaving = ref(false);
/** Closing stops what plays, and asks before measured places are lost. */
function leave() {
  flow.value.stop();
  // an added place can be measured again, the result is kept
  if (
    flow.value.step === "measure" &&
    flow.value.done.length &&
    !flow.value.adding
  )
    leaving.value = true;
  else open.value = false;
}
useStepFocus(
  open,
  computed(() =>
    flow.value.step === "measure"
      ? `measure ${flow.value.odd}`
      : (checked.value?.measurement.id ?? result.value?.id ?? "setup"),
  ),
  computed(() => flow.value.busy),
);
/** The dialog itself: its first field would bring up the keyboard of a phone. */
function focusDialog(event: Event) {
  event.preventDefault();
  (event.target as HTMLElement | null)?.focus();
}
function again() {
  moves.value.unchoose();
  result.value = null;
  checked.value = null;
  flow.value.restart();
}
watch(
  () =>
    flow.value.step === "measure"
      ? flow.value.goal
      : Number(flow.value.positions),
  (count) => emit("positions", count),
  { immediate: true },
);
</script>
