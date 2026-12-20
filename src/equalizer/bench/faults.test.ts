// @vitest-environment node
// Measurements that went wrong: are they right all the same, or called wrong?
// Claude AI, 2026-12-20.
import { describe, expect, it, vi } from "vitest";
import {
  analyse,
  checkRecording,
  measureProblem,
  trustedRange,
  trustOf,
  type Analysis,
} from "../measure/analysis";
import { lowerLimit } from "../measure/autofit";
import { logSweep } from "../measure/sweep";
import { FS, path, ROOMS, SPEAKERS, together, type Path } from "./acoustics";
import { addNoise, clip, hear, type Playback } from "./recording";
import { BANDS, level, measuredOne, minus, rmsIn } from "./judge";

// a busy machine may take its time
vi.setConfig({ testTimeout: 30_000 });

const { living } = ROOMS;
const room = path(living, SPEAKERS.small, [3.9, 2.2, 1], 3);
const sweep = logSweep(FS);
/** A quiet room: -68 dBFS of hiss, the sweep peaking at -14. */
const quiet = (p: Path, play?: Playback) =>
  addNoise(hear(p, play), "hiss", -68);
const base = quiet(room);

/** The error of a measured curve per band, dB rms, both at their own middle. */
const errors = (a: Analysis, truth: Path) => {
  const d = minus(level(a.response), level(measuredOne(truth)));
  return Object.fromEntries(
    Object.entries(BANDS).map(([k, [lo, hi]]) => [k, rmsIn(d, lo, hi)]),
  ) as Record<keyof typeof BANDS, number>;
};
const verdict = (a: Analysis) =>
  trustOf(3, 1, trustedRange(a.clear), lowerLimit(a.response));

describe("a measurement that went wrong", () => {
  it("is refused when it drowns in noise or clips", () => {
    expect(
      analyse(addNoise(base, "speech", -24), sweep, FS).problem,
    ).not.toBeNull();
    expect(measureProblem(checkRecording(clip(base, 10)), 60)).toBe("clipped");
  });

  it("is not called good when the speaker stopped halfway", () => {
    const a = analyse(quiet(room, { stopsAt: 4.5 }), sweep, FS);
    expect(verdict(a)).toBe("noise");
    // and nothing above what was played is trusted
    expect(trustedRange(a.clear)[1]).toBeLessThan(1500);
  });

  it("is right when playback stood still for a tenth of a second at most", () => {
    for (const [at, seconds] of [
      [4, 0.02],
      [5, 0.05],
      [6, 0.1],
    ]) {
      const a = analyse(quiet(room, { stall: { at, seconds } }), sweep, FS);
      expect(Math.max(...Object.values(errors(a, room)))).toBeLessThan(0.6);
      expect(a.problem).toBeNull();
    }
  });
  it("says so when playback stood still for longer", () => {
    for (const [at, seconds] of [
      [5, 0.2],
      [7.5, 0.2],
      [5, 0.5],
      [5, 2],
    ]) {
      const a = analyse(quiet(room, { stall: { at, seconds } }), sweep, FS);
      expect(errors(a, room).bass).toBeGreaterThan(3); // the damage itself
      expect(a.problem).toBe("interrupted");
    }
  });
  it("is not called interrupted for a speaker that distorts", () => {
    const top = base.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
    const bent = base.map((v) => {
      const x = v / top;
      return top * (x + 0.25 * x * x + 0.3 * x * x * x);
    });
    expect(analyse(bent, sweep, FS).problem).toBeNull();
  });
  it("stands a clock that runs 300 parts in a million off", () => {
    const a = analyse(quiet(room, { ppm: 300 }), sweep, FS);
    expect(Math.max(...Object.values(errors(a, room)))).toBeLessThan(0.6);
  });

  // traffic below 60 Hz once made "the test sweep was not heard", while everything above
  // 200 Hz was right to half a decibel
  it("does not call a sweep unheard because of a rumble", () => {
    const a = analyse(addNoise(base, "rumble", -35), sweep, FS);
    const e = errors(a, room);
    expect(e.low + e.mid).toBeLessThan(0.5);
    expect(a.problem).toBeNull();
    // the rumble itself is not taken for the speaker's bass
    expect(trustedRange(a.clear)[0]).toBeGreaterThan(50);
  });

  it.todo(
    "notices a phone that holds its recording level (bass 1-3 dB, treble 1-2 dB off, called good)",
  );

  const other = path(living, SPEAKERS.small, [3.9, 2.2, 1], 5, [0.6, 3.1, 0.9]);
  it("hears both speakers of a pair when the louder one is late", () => {
    const softer = {
      re: other.re.map((v) => v / 2),
      im: other.im.map((v) => v / 2),
    };
    const both = together(softer, room, 0.03);
    const e = errors(analyse(quiet(both), sweep, FS), both);
    expect(Math.max(e.bass, e.low)).toBeLessThan(0.8);
  });
});
