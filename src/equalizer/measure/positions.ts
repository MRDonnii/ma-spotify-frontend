// Where and how often to measure: the numbers of places to choose from, how long they take, what
// to say at each, and what several places together tell. Claude AI, 2026-12-20.
import { SPREAD_POINTS } from "../rooms/roomData";
import { normalise, positionSpread, RESPONSE_FREQS } from "./analysis";
import { RECORD_SECONDS } from "./session";

/** One place for the microphone. `x`, `y` and `height` are metres in the room, for a drawing;
 *  the measuring flow itself only shows `text`. */
export interface Spot {
  x: number;
  y: number;
  height: number;
  text: string;
}

/** Numbers of places to choose from; each has its hint in equalizer.measure.positions_hint. */
export const POSITION_CHOICES = [1, 3, 5, 7, 9, 12] as const;
export const DEFAULT_POSITIONS = 5;
/** From here on the places cover several seats. */
export const WIDE_FROM = 7;
/** General texts for the first places: equalizer.measure.spot.1 and on. */
export const GENERAL_SPOTS = 12;

/** Starting and stopping the speaker and the analysis, and moving the microphone. */
const AROUND_RECORDING_S = 3;
const MOVE_S = 10;
const WAKE_S = 10;

/** How long measuring takes, seconds. */
export const measuringSeconds = (positions: number, wake: boolean) =>
  positions * (RECORD_SECONDS + AROUND_RECORDING_S) +
  (positions - 1) * MOVE_S +
  (wake ? WAKE_S : 0);

/** The goal when more places are added to a measurement. */
export const nextGoal = (have: number) =>
  POSITION_CHOICES.find((n) => n > have) ?? have + 3;

const MID: [number, number] = [200, 2000];
const midLevel = (db: number[]) => {
  const mid = db.filter(
    (_, i) => RESPONSE_FREQS[i] >= MID[0] && RESPONSE_FREQS[i] <= MID[1],
  );
  return mid.reduce((s, v) => s + v, 0) / mid.length;
};

/** The places as if measured at one volume: one measured after the volume was changed is
 *  brought to the level of the others, or the loudest would decide the average. */
export function atOneVolume(
  responses: number[][],
  volumes: (number | null | undefined)[],
): number[][] {
  const first = responses.filter((_, i) => volumes[i] === volumes[0]);
  if (first.length === responses.length) return responses;
  const level = first.reduce((s, r) => s + midLevel(r), 0) / first.length;
  return responses.map((r, i) => {
    if (volumes[i] === volumes[0]) return r;
    const shift = level - midLevel(r);
    return r.map((v) => v + shift);
  });
}

/** How different the places are as one number, dB. With many places a few at the edge are
 *  always further off, so the furthest fifth does not count. */
export function typicalSpread(responses: number[][]): number {
  const spread = positionSpread(responses).sort((a, b) => a - b);
  return spread[Math.max(0, Math.ceil(spread.length * 0.8) - 1)] ?? 0;
}

/** About three points per octave are stored. */
const SPREAD_STEP = RESPONSE_FREQS.length / SPREAD_POINTS;

/** How much the places disagree per frequency (standard deviation, dB, a third of an octave
 *  wide), as SPREAD_POINTS values; null with fewer than three places. */
export function spreadByFrequency(responses: number[][]): number[] | null {
  if (responses.length < 3) return null;
  const level = responses.map((r) => normalise(r));
  const deviation = RESPONSE_FREQS.map((_, i) => {
    const mean = level.reduce((s, r) => s + r[i], 0) / level.length;
    const sum = level.reduce((s, r) => s + (r[i] - mean) ** 2, 0);
    return Math.sqrt(sum / (level.length - 1));
  });
  return Array.from({ length: SPREAD_POINTS }, (_, p) => {
    const at = p * SPREAD_STEP;
    const near = deviation.slice(
      Math.max(0, at - SPREAD_STEP / 2),
      at + SPREAD_STEP / 2 + 1,
    );
    return near.reduce((s, v) => s + v, 0) / near.length;
  });
}

/** The spread on all of RESPONSE_FREQS again. */
export const spreadOnGrid = (spread: number[]): number[] =>
  RESPONSE_FREQS.map((_, i) => {
    const p = Math.min(i / SPREAD_STEP, spread.length - 1);
    const lo = Math.floor(p);
    const hi = Math.min(lo + 1, spread.length - 1);
    return spread[lo] + (spread[hi] - spread[lo]) * (p - lo);
  });
