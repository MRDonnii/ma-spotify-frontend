// One speaker tried in several places, on top of the measuring flow: what has been measured,
// what is next, and the try an EQ is made from. Claude AI, 2026-12-20.
import { api } from "@/plugins/api";
import { $t } from "@/plugins/i18n";
import { useWakeLock } from "@vueuse/core";
import { computed, onBeforeUnmount, reactive, ref, watch, type Ref } from "vue";
import type { MicProfile } from "../measure/micProfile";
import type { MeasureFlow, Measured } from "../measure/useMeasureFlow";
import type { RoomMeasurement } from "../rooms/roomData";
import { useRooms } from "../rooms/useRooms";
import { placementOf, setPlacementSource, suggest } from "./suggest";
import {
  addTry,
  noMoves,
  removeTry,
  renameTry,
  roomMeasurement,
  type Try,
} from "./tries";
import { useMoveStore } from "./useMoveStore";
import { compareTries } from "./verdict";

/** A try that was chosen: what the room page needs to make it the room's EQ. */
export interface ChosenTry {
  try: Try;
  /** a copy for the room's own list */
  measurement: RoomMeasurement;
  /** the versions from where the speaker stood before are set apart with it */
  setApart: boolean;
}

export function useMoves(
  playerId: Ref<string>,
  mics: Ref<Record<string, MicProfile>>,
  flow: Ref<MeasureFlow>,
) {
  const store = useMoveStore();
  const { room } = useRooms();
  const moves = computed(() => store.moves(playerId.value));
  const tries = computed(() => moves.value.tries);
  const comparison = computed(() => compareTries(tries.value, mics.value));
  const latest = computed(() => tries.value.at(-1) ?? null);
  /** the latest try from where the speaker stands now, if one is left */
  const standing = computed(
    () => tries.value.filter((t) => t.place === moves.value.now).at(-1) ?? null,
  );

  const moved = computed(
    () => new Set(tries.value.map((t) => t.place)).size > 1,
  );
  // the speaker catalogue comes along with it, so it is fetched when it is needed
  void import("../placement/wallFacts")
    .then((m) => setPlacementSource(m.wallFacts))
    .catch(() => undefined);

  const suggestion = computed(() =>
    standing.value
      ? suggest(
          comparison.value,
          tries.value,
          // the drawing shows where it stood before it was moved
          moved.value ? {} : placementOf(playerId.value),
          standing.value,
        )
      : null,
  );

  /** what was done before the next measurement */
  const note = ref("");
  /** the try whose place the speaker stands in again; null when it was moved */
  const at = ref<string | null>(null);
  /** the microphone and the rest are being set up */
  const preparing = ref(false);
  /** … and have been, as a place was measured with it since the dialog was opened */
  const prepared = ref(false);
  const opening = ref(false);
  const chosen = ref<ChosenTry | null>(null);
  const here = computed(() => !!api.players[playerId.value]?.available);

  /** between the first measurement and the choice */
  const active = ref(false);

  /** counts up with every visit: an answer to an earlier one comes too late */
  let visit = 0;
  function open() {
    visit++;
    opening.value = false;
    active.value = false;
    preparing.value = false;
    prepared.value = false;
    chosen.value = null;
    note.value = "";
    at.value = null;
  }

  // the phone lies about while the speaker is carried: asleep it would end the session
  const screen = useWakeLock();
  watch(active, (on) => {
    if (!screen.isSupported.value) return;
    void (on ? screen.request("screen") : screen.release()).catch(
      () => undefined,
    );
  });
  onBeforeUnmount(() => void screen.release().catch(() => undefined));

  /** The next measurement. The first in a visit starts with the setup; after that only the
   *  place is new, and the flow turns the microphone on again by itself. */
  function measure() {
    // positions measured so far belong to another place
    flow.value.restart();
    if (prepared.value && !flow.value.note && !flow.value.micFailed)
      flow.value.begin();
    else preparing.value = true;
  }
  watch(
    () => flow.value.step,
    (step) => {
      if (step === "measure") preparing.value = false;
    },
  );

  function add({ measurement }: Measured) {
    active.value = true;
    prepared.value = true;
    const text =
      note.value ||
      (tries.value.length ? "" : $t("equalizer.moves.first_note"));
    const place = at.value;
    const keep = comparison.value?.best.id;
    note.value = "";
    at.value = null;
    void store.update(playerId.value, (m) =>
      addTry(m, measurement, text, place, keep),
    );
  }
  const rename = (id: string, text: string) =>
    store.update(playerId.value, (m) => renameTry(m, id, text));
  const remove = (id: string) =>
    store.update(playerId.value, (m) => removeTry(m, id));
  async function startOver() {
    note.value = "";
    at.value = null;
    await store.update(playerId.value, noMoves);
  }

  /** The versions the room has now belong to another place than this try. */
  const outdates = (t: Try) =>
    t.place !== moves.value.fits &&
    room(playerId.value).versions.some((v) => !v.archived);
  async function choose(t: Try) {
    if (opening.value) return;
    const mine = visit;
    opening.value = true;
    active.value = false;
    // done measuring: the speaker gets back what it had, until the new EQ is chosen
    await flow.value.release();
    if (mine !== visit) return;
    flow.value.restart();
    opening.value = false;
    chosen.value = {
      try: t,
      measurement: roomMeasurement(t),
      setApart: outdates(t),
    };
  }
  const unchoose = () => (chosen.value = null);

  return reactive({
    moves,
    tries,
    comparison,
    suggestion,
    latest,
    standing,
    note,
    at,
    preparing,
    opening,
    chosen,
    here,
    outdates,
    open,
    measure,
    add,
    rename,
    remove,
    startOver,
    choose,
    unchoose,
  });
}
export type MovesFlow = ReturnType<typeof useMoves>;
