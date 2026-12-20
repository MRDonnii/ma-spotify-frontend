// Several places: the numbers to choose from, what they tell together, and that a correction is
// gentler where they disagree. Claude AI, 2026-12-20.
import { describe, expect, it } from "vitest";
import { bandResponse } from "../biquad";
import { newBand } from "../model";
import {
  addMeasurement,
  emptyRoom,
  packRooms,
  readRooms,
  SPREAD_POINTS,
  type RoomMeasurement,
} from "../rooms/roomData";
import { oddPosition, powerAverage, RESPONSE_FREQS, trustOf } from "./analysis";
import { autoFit, confidence } from "./autofit";
import {
  atOneVolume,
  measuringSeconds,
  nextGoal,
  POSITION_CHOICES,
  spreadByFrequency,
  spreadOnGrid,
  typicalSpread,
} from "./positions";
import { micProblem } from "./recorder";

const peak = (freq: number, gain: number, q = 4) =>
  bandResponse({ ...newBand(freq), gain, q }, RESPONSE_FREQS);
const add = (...curves: number[][]) =>
  curves[0].map((_, i) => curves.reduce((s, c) => s + c[i], 0));
/** twelve places that share a peak at 60 Hz; at 180 Hz every other one has a peak or a dip */
const TWELVE = Array.from({ length: 12 }, (_, n) =>
  add(
    peak(60, 9 + (n % 3) * 0.5),
    peak(180, n % 2 ? 14 : -6, 3),
    peak(900, (n % 4) * 0.5, 1),
  ),
);

describe("several places", () => {
  it("offers up to twelve, and goes on from where a measurement stopped", () => {
    expect(POSITION_CHOICES.at(-1)).toBe(12);
    expect(nextGoal(2)).toBe(3);
    expect(nextGoal(5)).toBe(7);
    expect(nextGoal(12)).toBe(15);
    expect(measuringSeconds(12, true)).toBeGreaterThan(
      measuringSeconds(5, false) * 2,
    );
  });

  it("holds with twelve: no place is called odd, and one that is, is found", () => {
    expect(oddPosition(TWELVE)).toBeNull();
    const tilted = RESPONSE_FREQS.map((f) => 5 * Math.log2(f / 600));
    expect(oddPosition([...TWELVE.slice(0, 11), tilted])).toBe(11);
  });

  it("does not let a few far places decide the judgement", () => {
    const far = RESPONSE_FREQS.map((f) => 2.6 * Math.log2(f / 600));
    const places = [...TWELVE.slice(0, 10), far, far.map((v) => -v)];
    const spread = typicalSpread(places);
    expect(spread).toBeLessThan(3);
    expect(trustOf(12, spread, [20, 20000], 40)).toBe("good");
  });

  it("keeps places apart by the volume they were measured at", () => {
    const loud = TWELVE[0].map((v) => v + 12);
    const same = atOneVolume([TWELVE[0], TWELVE[1], loud], [30, 30, 50]);
    expect(same[2][100]).toBeCloseTo(
      TWELVE[0][100] + (same[2][0] - TWELVE[0][0]),
      6,
    );
    expect(Math.abs(same[2][100] - TWELVE[0][100])).toBeLessThan(1);
    expect(
      atOneVolume(
        TWELVE,
        TWELVE.map(() => 30),
      ),
    ).toBe(TWELVE);
  });

  it("corrects what they share and is gentle where they disagree", () => {
    const measured = powerAverage(TWELVE);
    const spread = spreadByFrequency(TWELVE)!;
    expect(spread).toHaveLength(SPREAD_POINTS);
    const near = (fit: ReturnType<typeof autoFit>, f: number) => {
      const i = RESPONSE_FREQS.findIndex((x) => x >= f);
      return fit.predicted[i] - measured[i];
    };
    const without = autoFit(measured, { kind: "flat" });
    const careful = autoFit(measured, {
      kind: "flat",
      spread: spreadOnGrid(spread),
    });
    expect(near(careful, 60)).toBeCloseTo(near(without, 60), 0);
    expect(near(without, 180)).toBeLessThan(-5);
    expect(near(careful, 180)).toBeGreaterThan(near(without, 180) * 0.5);
    expect(careful.uneven).toBeGreaterThan(140);
    expect(careful.uneven).toBeLessThan(230);
    expect(confidence(2)).toBe(1);
    expect(confidence(6)).toBe(0.5);
  });

  it("says nothing about the spread of one or two places", () => {
    expect(spreadByFrequency(TWELVE.slice(0, 2))).toBeNull();
  });
});

describe("a measurement with more places", () => {
  const m = (id: string, positions: number): RoomMeasurement => ({
    id,
    date: "2026-01-01T10:00:00.000Z",
    positions,
    db: powerAverage(TWELVE),
    spread: spreadByFrequency(TWELVE)!,
    device: "Phone",
    calibrated: false,
  });

  it("replaces itself, and takes no more room with twelve than with one", () => {
    const one = addMeasurement(emptyRoom(), m("a", 3));
    const more = addMeasurement(one, m("a", 12));
    expect(more.measurements.map((x) => x.positions)).toEqual([12]);
    const packed = JSON.stringify(packRooms({ rooms: { r: more }, mics: {} }));
    expect(packed.length).toBeLessThan(900);
    const back = readRooms(JSON.parse(packed)).rooms.r.measurements[0];
    expect(back.spread).toHaveLength(SPREAD_POINTS);
    expect(back.spread![10]).toBeCloseTo(m("a", 12).spread![10], 1);
  });
});

describe("a microphone that does not open", () => {
  it("is explained by its cause", () => {
    const named = (name: string) => micProblem({ name }, true);
    expect(named("NotAllowedError")).toBe("refused");
    expect(named("NotFoundError")).toBe("none");
    expect(named("NotReadableError")).toBe("busy");
    expect(named("TypeError")).toBe("other");
    expect(micProblem({ name: "TypeError" }, false)).toBe("https");
  });
});
