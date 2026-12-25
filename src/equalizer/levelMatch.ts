// Switching a speaker's EQ off and on at the same loudness: the louder of the two is turned
// down by what the EQ adds, so louder does not win. Claude AI, 2026-12-20.
import { DSPFilterType, type DSPConfig } from "@/plugins/api/interfaces";
import { bandResponse, logFreqs, totalResponse } from "./biquad";
import { insertBeforeLimiter } from "./limiter";
import { fromParametricEq } from "./maDsp";
import { newBand } from "./model";

const FREQS = logFreqs(200, 25, 16000);
export { FREQS as LEVEL_FREQS };
const OUTPUT_GAIN_LIMIT = 60;

/** How much each frequency counts: pink noise, which music resembles up to about 2 kHz and
 *  falls below by 3 dB per octave above, heard through the K weighting of BS.1770. */
const WEIGHT = (() => {
  const shelf = bandResponse(
    { ...newBand(1682, "HSC"), gain: 4, q: Math.SQRT1_2 },
    FREQS,
  );
  const cut = bandResponse({ ...newBand(38, "HP"), q: 0.5 }, FREQS);
  return FREQS.map((f, i) =>
    Math.pow(
      10,
      (shelf[i] + cut[i] - (f > 2000 ? 3 * Math.log2(f / 2000) : 0)) / 10,
    ),
  );
})();

/** Change in loudness of music through a response (dB on FREQS, one per channel). */
export function loudnessChange(channels: number[][]): number {
  const total = WEIGHT.reduce((s, w) => s + w, 0);
  const power =
    channels.reduce(
      (sum, db) =>
        sum +
        db.reduce((s, v, i) => s + WEIGHT[i] * Math.pow(10, v / 10), 0) / total,
      0,
    ) / channels.length;
  return 10 * Math.log10(power);
}

export type AbProblem = "no_eq" | "unknown_filter" | null;

/** Why a speaker's EQ cannot be compared, if it cannot. */
export function abProblem(config: DSPConfig): AbProblem {
  const on = config.enabled ? config.filters.filter((f) => f.enabled) : [];
  // the level of an impulse response is not known here, so it could not be matched
  if (on.some((f) => f.type === DSPFilterType.CONVOLUTION))
    return "unknown_filter";
  return on.some(
    (f) => f.type === DSPFilterType.PARAMETRIC_EQ && f.bands.length,
  )
    ? null
    : "no_eq";
}

export interface AbPlan {
  withEq: DSPConfig;
  withoutEq: DSPConfig;
  /** what the EQ does to the loudness, dB */
  changeDb: number;
}

/** The two settings to switch between. DSP stays on in both, the speaker's other filters are
 *  in both, and neither is ever louder than it was. */
export function abPlan(config: DSPConfig): AbPlan {
  let changeDb = 0;
  for (const f of config.filters) {
    if (!f.enabled || f.type !== DSPFilterType.PARAMETRIC_EQ) continue;
    const model = fromParametricEq(f);
    changeDb += loudnessChange([
      totalResponse(model, FREQS, "L"),
      totalResponse(model, FREQS, "R"),
    ]);
  }
  changeDb = Math.round(changeDb * 10) / 10;
  const turned = (c: DSPConfig, db: number): DSPConfig => {
    const gain = Math.max(-OUTPUT_GAIN_LIMIT, Math.round(db * 10) / 10);
    return gain
      ? {
          ...c,
          filters: insertBeforeLimiter(c.filters, {
            type: DSPFilterType.GAIN,
            enabled: true,
            gain,
          }),
        }
      : c;
  };
  const flat: DSPConfig = {
    ...config,
    filters: config.filters.map((f) =>
      f.type === DSPFilterType.PARAMETRIC_EQ ? { ...f, enabled: false } : f,
    ),
  };
  return {
    withEq: turned(config, Math.min(0, -changeDb)),
    withoutEq: turned(flat, Math.min(0, changeDb)),
    changeDb,
  };
}
