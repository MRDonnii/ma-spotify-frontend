import { describe, expect, it } from "vitest";
import { RESPONSE_FREQS, heardBySpeechMic, measureProblem } from "./analysis";
import { autoFit, defaultTarget, targetCurve } from "./autofit";
import { bandResponse } from "../biquad";
import { newBand } from "../model";

const at = (f: number) => RESPONSE_FREQS.findIndex((v) => v >= f);
/** A car's cabin: a wide lift of the bass, about 11 dB from 50 to 100 Hz. */
const CAR = bandResponse(
  { ...newBand(140, "LSC"), gain: 12, q: 0.8 },
  RESPONSE_FREQS,
).map((v, i) => v + (RESPONSE_FREQS[i] < 40 ? -20 : 0));

const correctionAt = (kind: "house" | "car", f: number) => {
  const fit = autoFit(CAR, { kind, maxHz: 1000, trusted: [30, 14000] });
  return fit.predicted[at(f)] - CAR[at(f)];
};

describe("a car", () => {
  it("keeps its bass, which a room's curve takes away", () => {
    for (const f of [50, 63, 80]) {
      expect(correctionAt("house", f)).toBeLessThan(-5);
      expect(correctionAt("car", f)).toBeGreaterThan(-3);
    }
  });

  it("is told from a room by how short it rings", () => {
    expect(defaultTarget(0.06)).toBe("car");
    expect(defaultTarget(0.28)).toBe("house");
    expect(defaultTarget(null)).toBe("house");
    expect(defaultTarget()).toBe("house");
  });

  it("differs from a room in the bass only", () => {
    const [car, house] = (["car", "house"] as const).map((kind) =>
      targetCurve({ kind }),
    );
    expect(car[at(40)] - house[at(40)]).toBeGreaterThan(5);
    expect(Math.abs(car[at(1000)] - house[at(1000)])).toBeLessThan(0.3);
    expect(car[at(10000)]).toBeCloseTo(house[at(10000)], 1);
  });
});

describe("a microphone for speech", () => {
  const cutAt = (hz: number) => RESPONSE_FREQS.map((f) => (f > hz ? -100 : 0));
  const ok = { peakDb: -12, clipped: false } as never;

  it("is known by the treble that is missing altogether", () => {
    expect(heardBySpeechMic(cutAt(4000))).toBe(true);
    expect(heardBySpeechMic(cutAt(8000))).toBe(true);
    expect(measureProblem(ok, 60, false, 0, true)).toBe("speech_mic");
  });

  it("is not mistaken for a dull speaker in a noisy room", () => {
    const dull = RESPONSE_FREQS.map((f) =>
      f > 4000 ? Math.max(-40, -24 * Math.log2(f / 4000)) : 0,
    );
    expect(heardBySpeechMic(dull)).toBe(false);
    expect(measureProblem(ok, 60)).toBe(null);
  });
});
