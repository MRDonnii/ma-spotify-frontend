// How loud a speaker sounds in its room, as one number two rooms can be compared by, and what
// the speaker's own DSP adds to it. Claude AI, 2026-12-20.
import { DSPFilterType, type DSPConfig } from "@/plugins/api/interfaces";
import { bandResponse } from "../biquad";
import { shortHash } from "../fir";
import { fromParametricEq } from "../maDsp";
import { RESPONSE_FREQS } from "../measure/analysis";
import { dspResponse } from "../measure/dspResponse";
import { newBand } from "../model";

/** Only what every speaker plays counts. Below it a small speaker has nothing, and a large one
 *  would be turned down for bass the small one is not asked for; above it a microphone and
 *  its direction decide more than the speaker does. */
export const COMPARED_RANGE: [number, number] = [200, 6300];
/** Loudness grows with the power in a band to about this power (Stevens): a single resonance
 *  or hole then counts as little as it is heard. */
const LOUDNESS_EXPONENT = 0.3;
/** Music falls off by 3 dB per octave above this, against pink noise. */
const MUSIC_KNEE_HZ = 2000;

const compared = RESPONSE_FREQS.map(
  (f) => f >= COMPARED_RANGE[0] && f <= COMPARED_RANGE[1],
);
/** The level of music at each frequency as the ear weighs it (the shelf of BS.1770), dB. */
const WEIGHT_DB = (() => {
  const shelf = bandResponse(
    { ...newBand(1682, "HSC"), gain: 4, q: Math.SQRT1_2 },
    RESPONSE_FREQS,
  );
  return RESPONSE_FREQS.map(
    (f, i) =>
      shelf[i] - (f > MUSIC_KNEE_HZ ? 3 * Math.log2(f / MUSIC_KNEE_HZ) : 0),
  );
})();

/** The loudness of music through a response (dB on RESPONSE_FREQS). Turning everything up by
 *  1 dB makes it exactly 1 dB more. */
export function loudness(response: number[]): number {
  let sum = 0;
  let count = 0;
  response.forEach((v, i) => {
    if (!compared[i]) return;
    sum += Math.pow(10, ((v + WEIGHT_DB[i]) / 10) * LOUDNESS_EXPONENT);
    count++;
  });
  return (10 / LOUDNESS_EXPONENT) * Math.log10(sum / count);
}

export interface DspLevel {
  /** what the DSP does at each frequency, preamps and gains included, dB */
  db: number[];
  /** a fingerprint of the filters whose effect is not known here; "" when there are none */
  unknown: string;
}

const powerMean = (a: number, b: number) =>
  10 * Math.log10((Math.pow(10, a / 10) + Math.pow(10, b / 10)) / 2);

/** What a speaker's whole DSP does to the level. */
export function dspLevel(config: DSPConfig): DspLevel {
  if (!config.enabled) return { db: RESPONSE_FREQS.map(() => 0), unknown: "" };
  const { db, unknown } = dspResponse(config, RESPONSE_FREQS);
  let gain = (config.input_gain || 0) + (config.output_gain || 0);
  for (const f of config.filters) {
    if (!f.enabled) continue;
    if (f.type === DSPFilterType.GAIN) gain += f.gain || 0;
    if (f.type === DSPFilterType.PARAMETRIC_EQ) {
      const { preamp, earPreamp } = fromParametricEq(f);
      gain += preamp + powerMean(earPreamp?.L ?? 0, earPreamp?.R ?? 0);
    }
  }
  // a limiter only holds back what would have clipped: music is not turned down by it
  const strange = config.filters.filter(
    (f) =>
      f.enabled &&
      unknown.includes(f.type) &&
      f.type !== DSPFilterType.SAFETY_LIMITER,
  );
  return {
    db: db.map((v) => v + gain),
    unknown: strange.length ? shortHash(JSON.stringify(strange)) : "",
  };
}
