// The state of one measurement, from the setup to the averaged result. Claude AI, 2026-12-20.
import { api } from "@/plugins/api";
import type { DSPConfig } from "@/plugins/api/interfaces";
import { $t } from "@/plugins/i18n";
import {
  computed,
  onBeforeUnmount,
  onMounted,
  reactive,
  ref,
  watch,
  type Ref,
} from "vue";
import { toast } from "vue-sonner";
import { useWakeLock } from "@vueuse/core";
import { newId, type RoomMeasurement } from "../rooms/roomData";
import { groupNote } from "../speakers";
import {
  applyCalibration,
  normalise,
  oddPosition,
  parseCalibration,
  powerAverage,
  trustedRange,
  trustOf,
  type Analysis,
  type Calibration,
} from "./analysis";
import { defaultRange, lowerLimit, type FitRange } from "./autofit";
import {
  atOneVolume,
  DEFAULT_POSITIONS,
  nextGoal,
  spreadByFrequency,
  typicalSpread,
} from "./positions";
import { averageDecay } from "../roomplan/decay";
import { rememberDevice, rememberedDevice } from "./device";
import { deviceKey, type MicProfile } from "./micProfile";
import { micAvailable, micProblem } from "./recorder";
import {
  bareSpeaker,
  hasPendingDsp,
  measurePosition,
  planDsp,
  playsEvening,
  stillBare,
  type BareSpeaker,
  type DspPlan,
} from "./session";
import { rememberQueue, tidyQueue, type QueuePlace } from "./testQueue";
import { useMicrophone } from "./useMicrophone";
import { useWake } from "./useWake";

/** "https" or "no_api", or null when it can be tried. */
const micBlocked = () => (micAvailable() ? null : micProblem(null));
const message = (err: unknown) => (err as Error)?.message || String(err);

/** A measured place: which of the steps it was, and how loud the speaker was set. */
export interface MeasuredSpot extends Analysis {
  spot: number;
  volume: number | null;
}

export interface Measured {
  measurement: RoomMeasurement;
  /** what the speaker had before it was measured */
  config: DSPConfig | null;
  dsp: DspPlan | null;
}

/** `checking`: measure with the correction on, so the speaker's DSP stays as it is. */
export function useMeasureFlow(
  playerId: Ref<string>,
  checking: Ref<boolean>,
  mics: Ref<Record<string, MicProfile>>,
  onDone: (result: Measured) => void,
  /** more measurements follow: the speaker's own filters stay off until close() or release() */
  more?: Ref<boolean>,
) {
  const microphone = useMicrophone();
  const waking = useWake(playerId);
  /** why this page cannot use a microphone at all */
  const blocked = micBlocked();
  const step = ref<"setup" | "measure">("setup");
  const device = ref("");
  const calibration = ref<Calibration>([]);
  const calibrationName = ref("");
  const positions = ref<number>(DEFAULT_POSITIONS);
  const dsp = ref<DspPlan | null>(null);
  const range = ref<FitRange>("mid");
  const done = ref<MeasuredSpot[]>([]);
  /** how many places this run is meant to have */
  const goal = ref<number>(DEFAULT_POSITIONS);
  /** places are added to a measurement that has its result already */
  const adding = ref(false);
  let finished: { id: string; date: string; spots: MeasuredSpot[] } | null =
    null;
  let heardBy = "";
  const last = ref<Analysis | null>(null);
  /** the position that does not fit the others, once all are measured */
  const odd = ref<number | null>(null);
  const busy = ref(false);
  const progress = ref(0);
  /** why the last try came to nothing */
  const trouble = ref("");

  // a phone that goes to sleep stops listening
  const screen = useWakeLock();
  watch(step, (now) => {
    if (!screen.isSupported.value) return;
    void (
      now === "measure" ? screen.request("screen") : screen.release()
    ).catch(() => undefined);
  });

  const player = computed(() => api.players[playerId.value]);
  const note = computed(() => (player.value ? groupNote(player.value) : null));
  const canPlay = computed(
    () =>
      !blocked &&
      !!player.value?.available &&
      !note.value &&
      (!checking.value || !!dsp.value),
  );
  const canStart = computed(() => canPlay.value && !!microphone.mic.value);
  /** a speaker that chimes is measured only while its session runs */
  const canMeasure = computed(
    () =>
      !busy.value &&
      (waking.need.value !== "required" || waking.phase.value === "ready"),
  );

  /** the step to measure next: the first that is missing */
  const spot = computed(() => {
    let n = 0;
    while (done.value.some((d) => d.spot === n)) n++;
    return n;
  });

  /** Forgets the places measured so far. */
  function restart() {
    step.value = "setup";
    done.value = [];
    last.value = null;
    odd.value = null;
    adding.value = false;
    finished = null;
    trouble.value = "";
  }
  // places heard by another microphone do not belong together
  watch(microphone.mic, (m) => {
    if (m && done.value.length && m.label !== heardBy) restart();
  });
  function begin() {
    goal.value = Math.max(Number(positions.value), done.value.length + 1);
    step.value = "measure";
  }
  /** More places for the measurement whose result is shown: the same one goes on. */
  const canAdd = computed(
    () => step.value === "setup" && !!done.value.length && canPlay.value,
  );
  function addMore() {
    adding.value = true;
    last.value = null;
    goal.value = nextGoal(done.value.length);
    step.value = "measure";
  }

  async function open() {
    restart();
    dsp.value = null;
    device.value = rememberedDevice($t("equalizer.measure.computer"));
    try {
      dsp.value = await planDsp(playerId.value);
    } catch (err) {
      toast.error($t("equalizer.measure.failed", [message(err)]));
    }
  }
  /** a calibrated microphone, or one whose own error is known */
  const profiled = computed(
    () => !!mics.value[deviceKey(device.value)]?.enabled,
  );
  watch(
    [calibration, profiled],
    () => {
      range.value = defaultRange(
        calibration.value.length > 0 || profiled.value,
      );
    },
    { immediate: true },
  );

  // ---------- the speaker as it is: its own filters off, once for all positions ----------
  let bare: BareSpeaker | null = null;
  /** counts up at every release: what was asked for before it comes too late */
  let round = 0;
  /** aborts what plays or is woken now */
  let run: AbortController | null = null;
  const stoppable = ref(false);
  /** where the speaker's queue stood before the first test file */
  let place: QueuePlace | undefined;
  let played = "";
  async function beforePlaying() {
    if (played) return;
    const mine = round;
    const stood = await rememberQueue(playerId.value);
    if (mine !== round) return;
    place = stood;
    played = playerId.value;
  }
  async function tidy() {
    const id = played;
    played = "";
    if (id) await tidyQueue(id, place).catch(() => undefined);
  }

  /** Silences the speaker at once; the places measured so far stay. */
  function stop() {
    if (!run) return;
    run.abort();
    run = null;
    stoppable.value = false;
    void api.queueCommandStop(playerId.value).catch(() => undefined);
  }
  /** Starts something that sounds; false when it was stopped or failed. */
  async function sounding(
    task: (signal: AbortSignal) => Promise<void>,
    failed: string,
  ): Promise<boolean> {
    const mine = new AbortController();
    run = mine;
    stoppable.value = true;
    busy.value = true;
    trouble.value = "";
    try {
      await makeBare();
      if (!mine.signal.aborted) await beforePlaying();
      if (!mine.signal.aborted) await task(mine.signal);
      return !mine.signal.aborted;
    } catch (err) {
      if (mine.signal.aborted) return false;
      trouble.value = $t(failed, [message(err)]);
      // one that stopped is opened anew by the next try
      await microphone.close();
      await release();
      return false;
    } finally {
      if (run === mine) {
        run = null;
        stoppable.value = false;
      }
      busy.value = false;
    }
  }
  async function microphoneOn(): Promise<boolean> {
    return !!microphone.mic.value || microphone.start();
  }
  /** the speaker's EQ is off and waits to be put back */
  const held = ref(false);
  async function makeBare() {
    if (checking.value || bare) return;
    const mine = round;
    const made = await bareSpeaker(playerId.value);
    if (mine !== round) await made.restore();
    else bare = made;
    held.value = !!bare && hasPendingDsp();
  }
  /** The speaker silent and its DSP exactly as it was, whatever happened. */
  async function release() {
    round++;
    const taken = bare;
    bare = null;
    held.value = false;
    stop();
    await waking.release().catch(() => undefined);
    try {
      await taken?.restore();
    } catch {
      toast.error($t("equalizer.measure.restore_failed"));
    }
    await tidy();
  }
  async function close() {
    restart();
    await Promise.allSettled([release(), microphone.close()]);
  }
  async function back() {
    busy.value = true;
    await release();
    busy.value = false;
    if (adding.value && finished) done.value = finished.spots;
    adding.value = false;
    odd.value = null;
    last.value = null;
    step.value = "setup";
  }
  /** A tab that closes cannot wait for an answer: everything is sent at once. */
  function leaveNow() {
    if (run || waking.phase.value !== "asleep")
      void api.queueCommandStop(playerId.value).catch(() => undefined);
    run?.abort();
    bare?.restoreNow();
    bare = null;
    // the page may be shown again from the browser's memory
    held.value = false;
  }
  /** A phone that is locked or shows another app stops listening, and soon running too. */
  function hidden() {
    if (!document.hidden || !run || !phone.matches) return;
    stop();
    void microphone.close();
    trouble.value = $t("equalizer.measure.interrupted");
  }
  const phone = window.matchMedia("(pointer: coarse)");
  onMounted(() => {
    window.addEventListener("pagehide", leaveNow);
    document.addEventListener("visibilitychange", hidden);
  });
  onBeforeUnmount(() => {
    window.removeEventListener("pagehide", leaveNow);
    document.removeEventListener("visibilitychange", hidden);
    void screen.release().catch(() => undefined);
    void release();
  });
  watch(device, (name) => name.trim() && rememberDevice(name.trim()));

  async function loadCalibration(file: File) {
    const cal = parseCalibration(await file.text());
    if (cal.length < 2) {
      toast.error($t("equalizer.measure.calibration_failed"));
      return;
    }
    calibration.value = cal;
    calibrationName.value = file.name;
  }

  /** Fails when another page changed the sound, as evening mode's plan does. */
  async function sameSound() {
    const id = playerId.value;
    if (bare ? await stillBare(id) : !(await playsEvening(id))) return;
    throw new Error($t("equalizer.measure.changed_meanwhile"));
  }

  const wake = () =>
    sounding((signal) => waking.wake(signal), "equalizer.measure.wake_failed");

  async function measureNext() {
    waking.check();
    if (!canMeasure.value) return;
    busy.value = true;
    const heard = await microphoneOn();
    busy.value = false;
    // turned on again, and it was another one: the places so far are gone
    if (!heard || step.value !== "measure") return;
    progress.value = 0;
    const measured = await sounding(async (signal) => {
      await sameSound();
      const a = await measurePosition(
        microphone.mic.value!,
        playerId.value,
        (p) => (progress.value = p),
        waking.phase.value === "ready",
        signal,
      );
      if (signal.aborted) return;
      await sameSound();
      if (signal.aborted) return;
      last.value = a;
      if (a.problem) return;
      heardBy = microphone.mic.value?.label ?? "";
      done.value = [
        ...done.value,
        { ...a, spot: spot.value, volume: player.value?.volume_level ?? null },
      ];
    }, "equalizer.measure.failed");
    if (measured && done.value.length >= goal.value) await finish();
  }

  /** The odd position away again, to be measured once more. */
  function dropOdd() {
    if (busy.value) return;
    done.value = done.value.filter((_, i) => i !== odd.value);
    last.value = null;
    odd.value = null;
  }

  async function finish(anyway = false) {
    if (busy.value || !done.value.length) return;
    if (!anyway) {
      odd.value = oddPosition(done.value.map((a) => a.response));
      if (odd.value !== null) return;
    }
    const spots = done.value;
    const responses = atOneVolume(
      spots.map((a) => a.response),
      spots.map((a) => a.volume),
    );
    const spread = spreadByFrequency(responses);
    const trusted = trustedRange(
      responses[0].map(
        (_, i) => spots.reduce((s, a) => s + a.clear[i], 0) / spots.length,
      ),
    );
    let db = powerAverage(responses);
    if (calibration.value.length) db = applyCalibration(db, calibration.value);
    const headset = microphone.mic.value?.headset;
    const decays = spots.flatMap((a) => (a.decay ? [a.decay] : []));
    const { seconds, doubleSlope } = averageDecay(decays);
    const decay = decays.length
      ? { seconds: seconds && Math.round(seconds * 100) / 100, doubleSlope }
      : undefined;
    const config = bare?.config ?? dsp.value?.config ?? null;
    busy.value = true;
    if (more?.value) {
      await waking.release().catch(() => undefined);
      await tidy();
    } else await release();
    await microphone.close();
    busy.value = false;
    // closed while the speaker was put back
    if (done.value !== spots) return;
    const { id, date } = finished ?? {
      id: newId(),
      date: new Date().toISOString(),
    };
    finished = { id, date, spots: spots };
    adding.value = false;
    last.value = null;
    odd.value = null;
    step.value = "setup";
    onDone({
      measurement: {
        id,
        date,
        positions: spots.length,
        db: normalise(db),
        trusted,
        // a headset's own sound cannot be told from the room's
        ...(headset
          ? {}
          : {
              trust: trustOf(
                responses.length,
                typicalSpread(responses),
                trusted,
                lowerLimit(db),
              ),
            }),
        ...(spread ? { spread } : {}),
        device: device.value.trim(),
        calibrated: calibration.value.length > 0,
        range: range.value,
        ...(decay ? { decay } : {}),
      },
      config,
      dsp: dsp.value,
    });
  }

  return reactive({
    mic: microphone.mic,
    mics: microphone.mics,
    micId: microphone.micId,
    opening: microphone.opening,
    micFailed: microphone.failed,
    level: microphone.level,
    startMic: microphone.start,
    wakePhase: waking.phase,
    wakeLapsed: waking.lapsed,
    wakeNeed: waking.need,
    blocked,
    trouble,
    stop,
    stoppable,
    step,
    device,
    calibrationName,
    positions,
    goal,
    spot,
    adding,
    canAdd,
    addMore,
    begin,
    restart,
    dsp,
    range,
    profiled,
    done,
    last,
    odd,
    dropOdd,
    busy,
    progress,
    note,
    canStart,
    canMeasure,
    open,
    close,
    release,
    held,
    back,
    loadCalibration,
    wake,
    measureNext,
    finish,
  });
}
export type MeasureFlow = ReturnType<typeof useMeasureFlow>;
