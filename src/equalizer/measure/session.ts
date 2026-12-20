// Running a room measurement on a speaker through Music Assistant: the sweep file is played as
// a plain URL from Music Assistant's own web server (an untagged WAV becomes a sound effect,
// which MA plays without volume normalization), while the browser records. The speaker's DSP
// is switched off once for the whole measurement and put back exactly afterwards. Claude AI, 2026-11-22.
import { api } from "@/plugins/api";
import {
  PlaybackState,
  QueueOption,
  type DSPConfig,
} from "@/plugins/api/interfaces";
import { $t } from "@/plugins/i18n";
import { saveDsp } from "../applyEq";
import { isEvening, withoutEvening } from "../evening/layer";
import { bareDsp, isBare } from "../rooms/chain";
import { estimateDecay } from "../roomplan/decay";
import { impulseOf } from "../roomplan/impulse";
import {
  analyse,
  RESPONSE_FREQS,
  type Analysis,
  type Deconvolution,
} from "./analysis";
import { hasPendingDsp, holdDsp, letGoDsp, restorePendingDsp } from "./heldDsp";
import { isTestItem } from "./testQueue";
import { dspResponse } from "./dspResponse";
import type { MicSession } from "./recorder";
import { logSweep, SILENCE, SWEEP, SWEEP_FILE } from "./sweep";

/** Recording length: the 10 s up to the end of the sweep plus a few for the delay. */
export const RECORD_SECONDS = 15;
/** Used once more when a slow speaker's sweep ran past the end of the short recording. The
 *  file is longer still (SWEEP.tail), so no music plays into either of them. */
export const RECORD_SECONDS_SLOW = 22;
/** What the room still needs after the sweep to ring out. */
const RING_OUT_SECONDS = 0.7;
const PLAY_AFTER_MS = 400;
const POLL_MS = 150;
const STOP_TIMEOUT_MS = 8000;
const PAUSE_TIMEOUT_MS = 4000;
const WAKE_TIMEOUT_MS = 20_000;
/** How long the chime may last once the speaker plays, and how long waking takes at least.
 *  Together well inside the silent file (SILENCE.seconds), so no music follows it. */
const CHIME_MS = 5000;
const WAKE_MIN_MS = 8000;
/** A speaker told to stop before it had started may still start this long after. */
const LATE_START_MS = 15_000;
/** One that took longer than this to start may have come too late for the short recording. */
const SLOW_START_MS = 3000;

export {
  clearPendingDsp,
  hasPendingDsp,
  holdDsp,
  restorePendingDsp,
  retryPendingDsp,
  type HeldDsp,
} from "./heldDsp";

/** Where the speaker fetches a file: Music Assistant's own address, so the server can reach
 *  it whatever address the app was opened on. */
function fileUrl(file: string): string {
  const info = api.serverInfo.value;
  const base = (info?.internal_url || info?.base_url || "").replace(/\/+$/, "");
  return `${base}/${file}`;
}

let filesPlayed = 0;
const playFile = (
  playerId: string,
  file: string,
  signal?: AbortSignal,
): Promise<void> => {
  filesPlayed++;
  const asked = api.playMedia(fileUrl(file), QueueOption.PLAY, {
    queue_id: playerId,
    suppressGlobalError: true,
  });
  return unlessStopped(asked, signal);
};

/** Waits, or fails at once when `signal` is aborted. */
const wait = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    if (signal?.aborted) return reject(stopped());
    const stop = () => {
      clearTimeout(timer);
      reject(stopped());
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", stop);
      resolve();
    }, ms);
    signal?.addEventListener("abort", stop, { once: true });
  });
const stopped = () => new DOMException("stopped", "AbortError");
const isPlaying = (playerId: string) =>
  api.players[playerId]?.playback_state === PlaybackState.PLAYING;

async function waitForPlaying(
  playerId: string,
  playing: boolean,
  timeoutMs: number,
  signal?: AbortSignal,
): Promise<boolean> {
  const until = Date.now() + timeoutMs;
  while (isPlaying(playerId) !== playing) {
    if (Date.now() > until) return false;
    await wait(POLL_MS, signal);
  }
  return true;
}

/** Silences the speaker between positions but keeps its session, so a Cast speaker does not
 *  play its chime again. One that plays on regardless is stopped: music never follows. */
async function holdSession(playerId: string): Promise<void> {
  try {
    await api.playerCommandPause(playerId);
    if (await waitForPlaying(playerId, false, PAUSE_TIMEOUT_MS)) return;
  } catch {
    // it could not be paused
  }
  await api.queueCommandStop(playerId);
}

/** Waits for the server, but not longer than until `signal` is aborted. */
const unlessStopped = <T>(task: Promise<T>, signal?: AbortSignal) =>
  new Promise<T>((resolve, reject) => {
    task.then(resolve, reject);
    if (signal?.aborted) reject(stopped());
    signal?.addEventListener("abort", () => reject(stopped()), { once: true });
  });

/** Stops the speaker, and once more if a test file still starts after that. */
async function hush(playerId: string): Promise<void> {
  await api.queueCommandStop(playerId).catch(() => undefined);
  const since = filesPlayed;
  void (async () => {
    const until = Date.now() + LATE_START_MS;
    // a new file is meant to play
    while (Date.now() < until && since === filesPlayed) {
      await wait(POLL_MS);
      if (since !== filesPlayed || !isPlaying(playerId)) continue;
      // music is the user's own again
      if (isTestItem(api.queues[playerId]?.current_item))
        await api.queueCommandStop(playerId).catch(() => undefined);
      return;
    }
  })();
}

/** Starts the speaker's session with a silent file and leaves it paused, the chime over. */
export async function wakeSpeaker(
  playerId: string,
  signal?: AbortSignal,
): Promise<void> {
  const started = Date.now();
  try {
    await playFile(playerId, SILENCE.file, signal);
    if (!(await waitForPlaying(playerId, true, WAKE_TIMEOUT_MS, signal)))
      throw new Error($t("equalizer.measure.no_start"));
    // some outputs say they play before the device has started
    await wait(
      Math.max(CHIME_MS, WAKE_MIN_MS - (Date.now() - started)),
      signal,
    );
  } catch (err) {
    await hush(playerId);
    throw err;
  }
  await holdSession(playerId);
}

/** Whether the sweep, heard `delayS` into the recording, was cut off by its end. */
export const sweepCutOff = (delayS: number, recordSeconds: number) =>
  delayS + SWEEP.seconds + RING_OUT_SECONDS > recordSeconds;

/** How long the speaker took to start; null when it did not. */
async function startTime(
  playerId: string,
  signal?: AbortSignal,
): Promise<number | null> {
  const asked = Date.now();
  const started = await waitForPlaying(
    playerId,
    true,
    RECORD_SECONDS * 1000,
    signal,
  ).catch(() => false);
  return started ? Date.now() - asked : null;
}

async function recordSweep(
  mic: MicSession,
  playerId: string,
  seconds: number,
  keepSession: boolean,
  onProgress?: (fraction: number) => void,
  signal?: AbortSignal,
): Promise<{ analysis: Analysis; startMs: number | null }> {
  const recording = mic.record(seconds, onProgress);
  // it can fail while the speaker is still being asked to play
  recording.catch(() => undefined);
  const cancel = () => mic.cancel?.();
  signal?.addEventListener("abort", cancel, { once: true });
  let samples: Float32Array;
  let start: Promise<number | null>;
  try {
    await wait(PLAY_AFTER_MS, signal);
    start = startTime(playerId, signal);
    await playFile(playerId, SWEEP_FILE, signal);
    samples = await recording;
    if (signal?.aborted) throw stopped();
  } catch (err) {
    cancel();
    await hush(playerId);
    throw signal?.aborted ? stopped() : err;
  } finally {
    signal?.removeEventListener("abort", cancel);
  }
  const startMs = await start;
  if (keepSession) await holdSession(playerId);
  else await api.queueCommandStop(playerId);
  // let the page show "analysing" before the heavy part
  await wait(50);
  const fs = mic.sampleRate;
  let heard: Deconvolution | undefined;
  const analysis = analyse(samples, logSweep(fs), fs, (d) => (heard = d));
  if (heard && !analysis.problem) {
    const { ir } = impulseOf(heard, samples.length, fs);
    analysis.decay = estimateDecay(ir, fs);
  }
  return { analysis, startMs };
}

/** Whether the short recording may have ended before the sweep had. */
export const worthLonger = (
  a: Pick<Analysis, "problem" | "delayS">,
  startMs: number | null,
) =>
  a.problem === "no_signal" || a.problem === "too_quiet"
    ? startMs === null ||
      startMs > SLOW_START_MS ||
      sweepCutOff(a.delayS, RECORD_SECONDS)
    : !a.problem && sweepCutOff(a.delayS, RECORD_SECONDS);

/** One microphone position: record, play the sweep, silence the speaker, analyse. The speaker
 *  stays silent afterwards; music starts only when the user presses play. `keepSession` is for
 *  a speaker that chimes (wake.ts): a sound before the sweep is then a problem, as it was
 *  most likely the chime. Aborting `signal` silences the speaker at once. */
export async function measurePosition(
  mic: MicSession,
  playerId: string,
  onProgress?: (fraction: number) => void,
  keepSession = false,
  signal?: AbortSignal,
): Promise<Analysis> {
  const record = async (seconds: number) => {
    const { analysis: a, startMs } = await recordSweep(
      mic,
      playerId,
      seconds,
      keepSession,
      onProgress,
      signal,
    );
    const chimed = keepSession && a.earlySound && !a.problem;
    return {
      startMs,
      analysis: chimed ? { ...a, problem: "early_sound" as const } : a,
    };
  };
  const short = await record(RECORD_SECONDS);
  if (!worthLonger(short.analysis, short.startMs)) return short.analysis;
  if (signal?.aborted) throw stopped();
  return (await record(RECORD_SECONDS_SLOW)).analysis;
}

export interface DspPlan {
  config: DSPConfig;
  /** the DSP's response, for what a correction is expected to give */
  db: number[];
  /** filters whose effect is not known here */
  unknown: string[];
}

export async function planDsp(playerId: string): Promise<DspPlan> {
  const config = withoutEvening(await api.getDSPConfig(playerId));
  const { db, unknown } = dspResponse(config, RESPONSE_FREQS);
  return { config, db, unknown };
}

/** Silences the speaker and waits for it, as the server restarts one that plays when its DSP
 *  changes: the music would come back into the measurement. */
export async function silence(playerId: string): Promise<void> {
  if (!isPlaying(playerId)) return;
  await api.queueCommandStop(playerId);
  if (!(await waitForPlaying(playerId, false, STOP_TIMEOUT_MS)))
    throw new Error($t("equalizer.measure.no_stop"));
}

export interface BareSpeaker {
  /** what the speaker had */
  config: DSPConfig;
  restore(): Promise<void>;
  /** Sends it at once, for a page that closes and cannot wait for an answer. What was kept
   *  stays until the next visit has seen that it arrived. */
  restoreNow(): void;
}

/** Switches everything that shapes the speaker's sound off for the whole measurement, so it
 *  and the room are measured as they are. */
export async function bareSpeaker(playerId: string): Promise<BareSpeaker> {
  // what an earlier one could not put back would be taken for the speaker's own
  if (hasPendingDsp()) await restorePendingDsp();
  if (hasPendingDsp()) throw new Error($t("equalizer.measure.still_held"));
  await silence(playerId);
  const config = await api.getDSPConfig(playerId);
  if (isBare(config))
    return {
      config,
      restore: async () => undefined,
      restoreNow: () => undefined,
    };
  const bare = bareDsp(config);
  const putBack = holdDsp(playerId, config, bare);
  const restore = async () => {
    await silence(playerId);
    await putBack();
  };
  try {
    await saveDsp(playerId, bare, config);
    // as the server keeps it
    putBack.changed(await api.getDSPConfig(playerId));
  } catch (err) {
    await restore().catch(() => undefined);
    throw err;
  }
  return {
    config,
    restore,
    restoreNow: () => {
      void api.saveDSPConfig(playerId, config).catch(() => undefined);
      // a page that the browser brings back has forgotten that it measured
      letGoDsp();
    },
  };
}

/** Whether the speaker still plays without its filters: another page may have changed it. */
export const stillBare = async (playerId: string) =>
  isBare(await api.getDSPConfig(playerId));
/** Whether it plays in evening mode, which a check of the normal sound cannot use. */
export const playsEvening = async (playerId: string) =>
  isEvening(await api.getDSPConfig(playerId));
