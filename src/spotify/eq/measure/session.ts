// Running a room measurement on a speaker through Music Assistant: the sweep file is played as
// a plain URL from Music Assistant's own web server (an untagged WAV becomes a sound effect,
// which MA plays without volume normalization), while the browser records. The speaker's DSP
// is either taken out of the result afterwards or, when it holds something that cannot be
// modelled, switched off for the measurement and put back exactly. Claude AI, 2026-11-22.
import { api } from "@/plugins/api";
import { QueueOption, type DSPConfig } from "@/plugins/api/interfaces";
import { analyse, RESPONSE_FREQS, type Analysis } from "./analysis";
import { dspResponse } from "./dspResponse";
import type { MicSession } from "./recorder";
import { logSweep, SWEEP, SWEEP_FILE } from "./sweep";

/** Recording length: the 10 s up to the end of the sweep plus a few for the delay. */
export const RECORD_SECONDS = 15;
/** Used once more when a slow speaker's sweep ran past the end of the short recording. The
 *  file is longer still (SWEEP.tail), so no music plays into either of them. */
export const RECORD_SECONDS_SLOW = 22;
/** What the room still needs after the sweep to ring out. */
const RING_OUT_SECONDS = 0.7;
const PLAY_AFTER_MS = 400;
const PENDING_KEY = "sp-eq-measure-dsp";

/** Where the speaker fetches the sweep: Music Assistant's own address, so the server can
 *  reach it whatever address the app was opened on. */
export function sweepUrl(): string {
  const info = api.serverInfo.value;
  const base = (info?.internal_url || info?.base_url || "").replace(/\/+$/, "");
  return `${base}/${SWEEP_FILE}`;
}

export function playSweep(playerId: string): Promise<void> {
  return api.playMedia(sweepUrl(), QueueOption.PLAY, {
    queue_id: playerId,
    suppressGlobalError: true,
  });
}

/** Whether the sweep, heard `delayS` into the recording, was cut off by its end. */
export const sweepCutOff = (delayS: number, recordSeconds: number) =>
  delayS + SWEEP.seconds + RING_OUT_SECONDS > recordSeconds;

async function recordSweep(
  mic: MicSession,
  playerId: string,
  seconds: number,
  onProgress?: (fraction: number) => void,
): Promise<Analysis> {
  const recording = mic.record(seconds, onProgress);
  await new Promise((r) => setTimeout(r, PLAY_AFTER_MS));
  let samples: Float32Array;
  try {
    await playSweep(playerId);
    samples = await recording;
  } finally {
    await api.queueCommandStop(playerId);
  }
  // let the page show "analysing" before the heavy part
  await new Promise((r) => setTimeout(r, 50));
  return analyse(samples, logSweep(mic.sampleRate), mic.sampleRate);
}

/** One microphone position: record, play the sweep, stop the speaker, analyse. The speaker
 *  stays silent afterwards; music starts only when the user presses play. */
export async function measurePosition(
  mic: MicSession,
  playerId: string,
  onProgress?: (fraction: number) => void,
): Promise<Analysis> {
  const short = await recordSweep(mic, playerId, RECORD_SECONDS, onProgress);
  if (short.problem || !sweepCutOff(short.delayS, RECORD_SECONDS)) return short;
  return recordSweep(mic, playerId, RECORD_SECONDS_SLOW, onProgress);
}

export interface DspPlan {
  config: DSPConfig;
  /** the DSP's response, taken out of the measurement (zero when switched off) */
  db: number[];
  /** filters that cannot be modelled: DSP must be switched off while measuring */
  unknown: string[];
}

export async function planDsp(playerId: string): Promise<DspPlan> {
  const config = await api.getDSPConfig(playerId);
  const { db, unknown } = dspResponse(config, RESPONSE_FREQS);
  return { config, db, unknown };
}

/** Switches the speaker's DSP off and returns how to put it back exactly. The original is
 *  also kept in the browser, so it is put back after a closed tab too. */
export async function dspOffWhileMeasuring(
  playerId: string,
  config: DSPConfig,
): Promise<() => Promise<void>> {
  localStorage.setItem(PENDING_KEY, JSON.stringify({ playerId, config }));
  await api.saveDSPConfig(playerId, { ...config, enabled: false });
  return async () => {
    await api.saveDSPConfig(playerId, config);
    localStorage.removeItem(PENDING_KEY);
  };
}

/** A DSP switched off by a measurement that never finished: put it back. */
export async function restorePendingDsp(): Promise<string | null> {
  const raw = localStorage.getItem(PENDING_KEY);
  if (!raw) return null;
  try {
    const { playerId, config } = JSON.parse(raw) as {
      playerId: string;
      config: DSPConfig;
    };
    await api.saveDSPConfig(playerId, config);
    localStorage.removeItem(PENDING_KEY);
    return playerId;
  } catch {
    return null;
  }
}
