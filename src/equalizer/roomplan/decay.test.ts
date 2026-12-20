import { describe, expect, it } from "vitest";
import { fft } from "../fir";
import { logSweep, SWEEP } from "../measure/sweep";
import { averageDecay, estimateDecay, decayWord, type Decay } from "./decay";
import {
  decaySeconds,
  impulseFromRecording,
  sweepReaches,
  TOP_HZ,
} from "./impulse";
import { random } from "./testRooms";

// the highest band ends at 5.7 kHz, so this is enough and quick
const FS = 16000;

/** White noise (normal) that dies away as given, with steady noise under it. */
function room(
  slopes: { t60: number; db: number }[],
  noiseDb: number,
  seconds: number,
  seed = 1,
  fs = FS,
) {
  const next = random(seed);
  const gauss = () =>
    Math.sqrt(-2 * Math.log(1 - next())) * Math.cos(2 * Math.PI * next());
  const noise = Math.pow(10, noiseDb / 20);
  const k = slopes.map((s) => Math.log(1000) / s.t60 / fs);
  const a = slopes.map((s) => Math.pow(10, s.db / 10));
  return Float64Array.from({ length: Math.round(seconds * fs) }, (_, i) => {
    const power = k.reduce((s, kk, j) => s + a[j] * Math.exp(-2 * kk * i), 0);
    return gauss() * Math.sqrt(power) + gauss() * noise;
  });
}

describe("the decay time", { timeout: 60_000 }, () => {
  it("is found in every band, for short and long rooms", () => {
    for (const t60 of [0.2, 0.35, 0.5, 0.8, 1.3, 2]) {
      const many = averageDecay(
        Array.from({ length: 8 }, (_, s) =>
          estimateDecay(room([{ t60, db: 0 }], -60, 3, s), FS),
        ),
      );
      for (const b of many.bands) {
        expect(Math.abs(b.t20! / t60 - 1), `${t60} s T20 ${b.hz}`).toBeLessThan(
          0.15,
        );
        expect(Math.abs(b.t30! / t60 - 1), `${t60} s T30 ${b.hz}`).toBeLessThan(
          0.12,
        );
      }
      expect(Math.abs(many.seconds! / t60 - 1)).toBeLessThan(0.08);
      expect(many.doubleSlope).toBe(false);
    }
  });

  it("is not stretched by noise: right, or not given", () => {
    for (const noise of [-70, -50, -42, -38, -34, -28, -20, -10])
      for (const seed of [1, 2, 3]) {
        const d = estimateDecay(
          room([{ t60: 0.6, db: 0 }], noise, 3, seed),
          FS,
        );
        if (d.seconds !== null)
          expect(Math.abs(d.seconds / 0.6 - 1), `${noise} dB`).toBeLessThan(
            0.15,
          );
        if (noise >= -28) expect(d.seconds).toBeNull();
        if (noise <= -42) expect(d.seconds).not.toBeNull();
      }
  });

  it("gives T20 but not T30 when there is room for only one", () => {
    const d = estimateDecay(room([{ t60: 0.6, db: 0 }], -40, 3), FS);
    expect(d.bands.filter((b) => b.t20 !== null).length).toBeGreaterThan(2);
    expect(d.bands.every((b) => b.t30 === null)).toBe(true);
  });

  it("follows a double slope as it is without noise", () => {
    const slopes = [
      { t60: 0.35, db: 0 },
      { t60: 1.4, db: -22 },
    ];
    // the exact curve of energy still to come
    const left = (t: number) =>
      slopes.reduce(
        (s, o) =>
          s + Math.pow(10, o.db / 10) * o.t60 * Math.pow(10, (-6 * t) / o.t60),
        0,
      );
    const exact = (low: number) => {
      const pts: [number, number][] = [];
      for (let t = 0; t < 2; t += 0.0005) {
        const v = 10 * Math.log10(left(t) / left(0));
        if (v <= -5 && v >= low) pts.push([t, v]);
      }
      const mt = pts.reduce((s, p) => s + p[0], 0) / pts.length;
      const mv = pts.reduce((s, p) => s + p[1], 0) / pts.length;
      return (
        -60 /
        (pts.reduce((s, p) => s + (p[0] - mt) * (p[1] - mv), 0) /
          pts.reduce((s, p) => s + (p[0] - mt) ** 2, 0))
      );
    };
    const d = averageDecay(
      [1, 2, 3, 4].map((s) => estimateDecay(room(slopes, -65, 4, s), FS)),
    );
    expect(d.doubleSlope).toBe(true);
    expect(Math.abs(d.seconds! / exact(-25) - 1)).toBeLessThan(0.12);
    const t30 = d.bands.find((b) => b.hz === 1000)!.t30!;
    expect(Math.abs(t30 / exact(-35) - 1)).toBeLessThan(0.15);
  });

  it("is null for silence, pure noise and something too short", () => {
    const none = (d: Decay) => {
      expect(d.seconds).toBeNull();
      expect(d.bands.every((b) => b.t20 === null && b.t30 === null)).toBe(true);
    };
    none(estimateDecay(new Float64Array(FS), FS));
    none(estimateDecay(new Float64Array(0), FS));
    for (const s of [1, 2, 3, 4, 5])
      none(estimateDecay(room([], -20, 3, s), FS));
    none(estimateDecay(room([{ t60: 0.5, db: 0 }], -60, 0.2), FS));
    // cut off long before it was quiet
    expect(
      estimateDecay(room([{ t60: 3, db: 0 }], -80, 0.6), FS).seconds,
    ).toBeNull();
  });

  it("works at other sample rates", () => {
    const d = estimateDecay(
      room([{ t60: 0.5, db: 0 }], -60, 2, 7, 44100),
      44100,
    );
    expect(Math.abs(d.seconds! / 0.5 - 1)).toBeLessThan(0.12);
  });

  it("is averaged only where at least half the positions could tell", () => {
    const of = (t: number | null): Decay => ({
      bands: [250, 500, 1000, 2000, 4000].map((hz) => ({
        hz,
        t20: t,
        t30: null,
      })),
      seconds: t,
      doubleSlope: false,
    });
    expect(averageDecay([of(0.4), of(0.6), of(null)]).seconds).toBeCloseTo(0.5);
    expect(averageDecay([of(0.4), of(null), of(null)]).seconds).toBeNull();
    expect(averageDecay([]).seconds).toBeNull();
  });

  it("sees no bend when only some positions could follow the fall to 30 dB", () => {
    const of = (t20: number, t30: number | null): Decay => ({
      bands: [250, 500, 1000, 2000, 4000].map((hz) => ({ hz, t20, t30 })),
      seconds: t20,
      doubleSlope: false,
    });
    // every position falls evenly; the two that ring longest are the ones with a T30
    const d = averageDecay([
      of(0.35, null),
      of(0.4, null),
      of(0.55, 0.55),
      of(0.55, 0.55),
    ]);
    expect(d.doubleSlope).toBe(false);
    const bent = [of(0.4, 0.6), of(0.45, 0.6), of(0.6, null)];
    expect(averageDecay(bent).doubleSlope).toBe(true);
  });
});

describe("the impulse response for it", () => {
  it("has room for the fall even when a recording is as short as is accepted", () => {
    expect(sweepReaches(SWEEP.f2)).toBeCloseTo(SWEEP.seconds);
    expect(SWEEP.seconds - sweepReaches(TOP_HZ)).toBeGreaterThan(1.6);
    expect(decaySeconds(SWEEP.seconds + 0.7, 0)).toBeGreaterThan(2.3);
    expect(decaySeconds(15, 1.5)).toBe(5);
    expect(decaySeconds(5, 1)).toBe(0);
  });

  it("gives the decay of a room from a 48 kHz recording of the sweep", () => {
    const fs = 48000;
    const t60 = 0.7;
    const delayS = 1.3;
    const recordedS = delayS + SWEEP.seconds + 0.75; // just accepted
    const ir = room([{ t60, db: 0 }], -300, 1.2, 3, fs);
    ir[0] = 4;
    // the sweep through the room, by way of the spectrum
    const n = 2 ** 19 * 2;
    const [ar, ai, br, bi] = [0, 1, 2, 3].map(() => new Float64Array(n));
    const sweep = logSweep(fs);
    ar.set(sweep);
    br.set(ir);
    fft(ar, ai);
    fft(br, bi);
    for (let k = 0; k < n; k++)
      [ar[k], ai[k]] = [
        ar[k] * br[k] - ai[k] * bi[k],
        ar[k] * bi[k] + ai[k] * br[k],
      ];
    fft(ar, ai, true);
    const next = random(9);
    const delay = Math.round(delayS * fs);
    const recording = Float32Array.from(
      { length: Math.round(recordedS * fs) },
      (_, i) => (i >= delay ? ar[i - delay] * 0.02 : 0) + (next() - 0.5) * 2e-3,
    );
    const got = impulseFromRecording(recording, sweep, fs);
    expect(got.ir.length / fs).toBeGreaterThan(2.3);
    const d = estimateDecay(got.ir, got.sampleRate);
    for (const b of d.bands)
      expect(Math.abs(b.t20! / t60 - 1), `${b.hz} Hz`).toBeLessThan(0.2);
    expect(Math.abs(d.seconds! / t60 - 1)).toBeLessThan(0.15);
  }, 60_000);
});

describe("the word for it", () => {
  it("goes from dampened over normal to rings, later in a large room", () => {
    const order = ["dampened", "normal", "rings"];
    for (const volume of [undefined, 20, 50, 120, 300]) {
      let last = 0;
      for (let t = 0.05; t < 3; t += 0.05) {
        const now = order.indexOf(decayWord(t, volume));
        expect(now).toBeGreaterThanOrEqual(last);
        last = now;
      }
      expect(last).toBe(2);
    }
    expect(decayWord(0.45, 50)).toBe("normal");
    expect(decayWord(0.7, 30)).toBe("rings");
    expect(decayWord(0.7, 150)).toBe("normal");
    // without a size only the clear cases
    expect(decayWord(0.7)).toBe("normal");
    expect(decayWord(1)).toBe("rings");
  });
});
