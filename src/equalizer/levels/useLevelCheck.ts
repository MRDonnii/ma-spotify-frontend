// A round of checks: the microphone, one volume for all, and one room after the other. Nothing
// plays by itself afterwards. Claude AI, 2026-12-20.
import { api } from "@/plugins/api";
import type { DSPConfig } from "@/plugins/api/interfaces";
import { $t } from "@/plugins/i18n";
import { useWakeLock } from "@vueuse/core";
import {
  computed,
  onBeforeUnmount,
  onMounted,
  reactive,
  ref,
  watch,
} from "vue";
import { toast } from "vue-sonner";
import { sameChain } from "../applyEq";
import { powerAverage, type Analysis } from "../measure/analysis";
import { rememberedDevice } from "../measure/device";
import { micAvailable, micProblem } from "../measure/recorder";
import { measurePosition } from "../measure/session";
import { useMicrophone } from "../measure/useMicrophone";
import { useWake } from "../measure/useWake";
import { newId } from "../rooms/roomData";
import {
  addCheck,
  differences,
  micProcessing,
  type Conditions,
  type LevelCheck,
} from "./levelData";
import { isEvening } from "../evening/layer";
import { dspLevel, loudness } from "./loudness";
import { useLevels } from "./useLevels";
import { speakerHold } from "./speakerHold";
import { restorePendingVolume } from "./volumeHold";

/** Two places per room: one alone can stand in a spot where the room plays tricks. */
export const PLACES = 2;
export const VOLUME = { min: 10, max: 80, step: 5, usual: 30 } as const;
const DEVICE_KEY = "sp-eq-level-device";

/** This browser on this device: another one may treat the microphone differently. */
function deviceId(): string {
  const known = localStorage.getItem(DEVICE_KEY);
  if (known) return known;
  const id = newId();
  localStorage.setItem(DEVICE_KEY, id);
  return id;
}
const message = (err: unknown) => (err as Error)?.message || String(err);

export function useLevelCheck(onChecked: () => void) {
  const { state, update } = useLevels();
  const microphone = useMicrophone();
  const playerId = ref("");
  const waking = useWake(playerId);
  /** why this page cannot use a microphone at all */
  const noMic = micAvailable() ? null : micProblem(null);
  const step = ref<"setup" | "rooms" | "run">("setup");
  const chosenVolume = ref<number>(VOLUME.usual);
  const done = ref<Analysis[]>([]);
  const last = ref<Analysis | null>(null);
  /** someone turned the speaker up or down while it was checked */
  const moved = ref(false);
  const busy = ref(false);
  /** something sounds that can be stopped */
  const stoppable = ref(false);
  const progress = ref(0);

  const begun = computed(() => Object.keys(state.value.checks).length > 0);
  /** the volume of this round: fixed once a room has been checked */
  const volume = computed({
    get: () =>
      begun.value && state.value.round
        ? state.value.round.volume
        : chosenVolume.value,
    set: (v) => (chosenVolume.value = v),
  });
  const under = computed<Conditions | null>(() => {
    const mic = microphone.mic.value;
    if (!mic) return null;
    return {
      deviceId: deviceId(),
      device: rememberedDevice($t("equalizer.measure.computer")),
      mic: mic.label,
      processing: micProcessing(mic.settings ?? {}),
      volume: volume.value,
    };
  });
  /** why this microphone cannot go on with the round, if it cannot */
  const conflict = computed(() =>
    begun.value && state.value.round && under.value
      ? differences(state.value.round, under.value)
      : [],
  );
  const canGoOn = computed(
    () =>
      !noMic &&
      !!under.value &&
      under.value.processing !== "processed" &&
      !conflict.value.length,
  );
  const player = computed(() => api.players[playerId.value]);
  const canMeasure = computed(
    () =>
      !busy.value &&
      // one that has stopped is opened again first
      (canGoOn.value || !microphone.mic.value) &&
      (waking.need.value !== "required" || waking.phase.value === "ready"),
  );

  // a phone that goes to sleep stops listening
  const screen = useWakeLock();
  watch(step, (now) => {
    if (!screen.isSupported.value) return;
    void (now === "setup" ? screen.release() : screen.request("screen")).catch(
      () => undefined,
    );
  });

  /** A fresh round: no earlier check is compared with the new ones. */
  const startOver = () => {
    const before = state.value.round?.volume;
    if (before) chosenVolume.value = before;
    return update((s) => ({ ...s, round: null, checks: {} }));
  };

  // ---------- one room ----------
  const speaker = speakerHold();
  let gone = false;
  /** aborts what plays or is woken now */
  let playing: AbortController | null = null;
  /** how the places so far were heard */
  let heardWith: { config: DSPConfig; under: Conditions } | null = null;

  /** Silences the speaker at once; the place measured so far stays. */
  function stop() {
    if (!playing) return;
    playing.abort();
    playing = null;
    stoppable.value = false;
    void api.queueCommandStop(playerId.value).catch(() => undefined);
  }
  /** The speaker silent, and its volume and queue as they were. */
  async function release() {
    // it is stopped below
    playing?.abort();
    playing = null;
    stoppable.value = false;
    await waking.release().catch(() => undefined);
    await speaker.release();
  }

  async function open() {
    step.value = "setup";
    await restorePendingVolume();
  }
  function choose(id: string) {
    playerId.value = id;
    done.value = [];
    last.value = null;
    moved.value = false;
    heardWith = null;
    step.value = "run";
  }
  async function back(to: "rooms" | "setup" = "rooms") {
    busy.value = true;
    await release();
    busy.value = false;
    step.value = to;
  }
  async function close() {
    step.value = "setup";
    await Promise.allSettled([release(), microphone.close()]);
  }
  function leaveNow() {
    const sounding = !!playing || waking.phase.value !== "asleep";
    playing?.abort();
    if (sounding)
      void api.queueCommandStop(playerId.value).catch(() => undefined);
    speaker.leaveNow();
  }
  /** A phone that is locked or shows another app stops listening, and soon running too. */
  const phone = window.matchMedia("(pointer: coarse)");
  function hidden() {
    if (!document.hidden || !playing || !phone.matches) return;
    stop();
    void microphone.close();
    toast.error($t("equalizer.measure.interrupted"));
  }
  onMounted(() => {
    window.addEventListener("pagehide", leaveNow);
    document.addEventListener("visibilitychange", hidden);
  });
  onBeforeUnmount(() => {
    window.removeEventListener("pagehide", leaveNow);
    document.removeEventListener("visibilitychange", hidden);
    gone = true;
    void screen.release().catch(() => undefined);
    void release();
  });

  /** Runs one step with the speaker; when it fails the speaker is as it was. */
  async function run(
    failed: string,
    task: (signal: AbortSignal, config: DSPConfig) => Promise<void>,
  ) {
    const mine = new AbortController();
    playing = mine;
    stoppable.value = true;
    busy.value = true;
    progress.value = 0;
    try {
      const config = await speaker.prepare(playerId.value, volume.value);
      if (!mine.signal.aborted) await task(mine.signal, config);
    } catch (err) {
      if (mine.signal.aborted) return;
      if (!gone) toast.error($t(failed, [message(err)]));
      // one that stopped is opened anew by the next try
      await microphone.close();
      await release();
    } finally {
      if (playing === mine) {
        playing = null;
        stoppable.value = false;
      }
      busy.value = false;
    }
  }
  const wake = () =>
    run("equalizer.measure.wake_failed", (signal) => waking.wake(signal));
  async function measureNext() {
    waking.check();
    if (!canMeasure.value) return;
    if (!microphone.mic.value) {
      busy.value = true;
      await microphone.start();
      busy.value = false;
      if (gone || step.value !== "run") return;
    }
    const mic = microphone.mic.value;
    const now = under.value;
    // what is wrong with the microphone is told where it is chosen
    if (!mic || !now || !canGoOn.value) return back("setup");
    await run("equalizer.measure.failed", async (signal, config) => {
      // another sound or another microphone: the first place cannot be used with this one
      if (
        heardWith &&
        (!sameChain(heardWith.config, config) ||
          differences(heardWith.under, now).length)
      )
        done.value = [];
      heardWith = { config, under: now };
      const a = await measurePosition(
        mic,
        playerId.value,
        (p) => (progress.value = p),
        waking.phase.value === "ready",
        signal,
      );
      if (signal.aborted) return;
      // a plan may have switched it on meanwhile
      if (isEvening(await api.getDSPConfig(playerId.value)))
        throw new Error($t("equalizer.levels.evening_on"));
      if (signal.aborted) return;
      moved.value = !speaker.still();
      last.value = a;
      if (moved.value) {
        // what was heard before may have been at the other volume too
        done.value = [];
        await release();
      } else if (!a.problem) {
        done.value = [...done.value, a];
      }
      if (done.value.length >= PLACES) await finish(config, now);
    });
  }

  async function finish(config: DSPConfig, conditions: Conditions) {
    const { db: added, unknown } = dspLevel(config);
    const responses = done.value.map((a) => a.response);
    const heard = responses.map(loudness);
    const db = powerAverage(responses).map((v, i) => v - added[i]);
    const old = state.value.checks[playerId.value];
    const comparable =
      old &&
      old.unknown === unknown &&
      !differences(old.under, conditions).length;
    const check: LevelCheck = {
      date: new Date().toISOString(),
      under: conditions,
      db,
      unknown,
      spread: Math.max(...heard) - Math.min(...heard),
      ...(comparable ? { repeat: loudness(db) - loudness(old.db) } : {}),
      ...(old?.out ? { out: true } : {}),
    };
    const id = playerId.value;
    await release();
    if (!(await update((s) => addCheck(s, id, check)))) return;
    // it may have been closed meanwhile
    if (step.value === "run" && !gone) step.value = "rooms";
    onChecked();
  }

  return reactive({
    mic: microphone.mic,
    mics: microphone.mics,
    micId: microphone.micId,
    opening: microphone.opening,
    micFailed: microphone.failed,
    level: microphone.level,
    start: microphone.start,
    noMic,
    step,
    volume,
    begun,
    under,
    conflict,
    canGoOn,
    canMeasure,
    startOver,
    playerId,
    player,
    done,
    last,
    moved,
    busy,
    stoppable,
    stop,
    progress,
    wakePhase: waking.phase,
    wakeLapsed: waking.lapsed,
    wakeNeed: waking.need,
    open,
    close,
    choose,
    back,
    wake,
    measureNext,
  });
}
export type LevelCheckFlow = ReturnType<typeof useLevelCheck>;
