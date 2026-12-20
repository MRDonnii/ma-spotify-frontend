// The impulse response of a room, long enough to hear it die away. `analyse` only uses the
// first 0.8 s, but the deconvolution behind it holds all of the recording.
//
// How long: the sweep plays the high notes last, so what comes after them is what limits it.
// The top of the 4 kHz band is played 7.4 s into the 9 s sweep. A recording that is accepted
// ends at least 0.7 s after the sweep, so there are always 2.3 s after that note, and usually
// about 5. Past the end of the recording there is neither room nor noise, so it must be cut
// there: silence would otherwise look like a very low noise. Claude AI, 2026-12-20.
import { deconvolve, type Deconvolution } from "../measure/analysis";
import { SWEEP } from "../measure/sweep";

/** The upper edge of the highest band a decay is worked out for. */
export const TOP_HZ = 4000 * Math.SQRT2;
/** Rooms are quiet long before this. */
export const LONGEST_S = 5;

/** When the sweep plays a note, in seconds from its start. */
export const sweepReaches = (hz: number) =>
  (SWEEP.seconds * Math.log(hz / SWEEP.f1)) / Math.log(SWEEP.f2 / SWEEP.f1);

/** How many seconds of the impulse response a recording holds. */
export const decaySeconds = (recordedS: number, delayS: number) =>
  Math.min(LONGEST_S, Math.max(0, recordedS - delayS - sweepReaches(TOP_HZ)));

export interface RoomImpulse {
  /** from the direct sound on */
  ir: Float64Array;
  sampleRate: number;
}

/** From a deconvolution that was made already (saves doing it twice). */
export function impulseOf(
  d: Deconvolution,
  recordedSamples: number,
  fs: number,
): RoomImpulse {
  const n = d.ir.length;
  const seconds = decaySeconds(recordedSamples / fs, d.start / fs);
  const ir = new Float64Array(Math.floor(seconds * fs));
  for (let i = 0; i < ir.length; i++) ir[i] = d.ir[(d.start + i) % n];
  return { ir, sampleRate: fs };
}

/** From a recording of the sweep (as `analyse` gets it). */
export const impulseFromRecording = (
  recording: Float32Array | Float64Array,
  sweep: Float64Array,
  fs: number,
): RoomImpulse =>
  impulseOf(deconvolve(recording, sweep, fs), recording.length, fs);
