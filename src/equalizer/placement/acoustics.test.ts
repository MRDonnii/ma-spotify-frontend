import { describe, expect, it } from "vitest";
import { RESPONSE_FREQS } from "../measure/analysis";
import {
  alikeDirections,
  baffleBassHz,
  bassFeatures,
  cancellationInMeasurement,
  modeInMeasurement,
  rearCancellation,
  roomModes,
} from "./acoustics";
import type { Layout } from "./layout";
import { resolveSpeaker } from "./resolve";

const layout: Layout = {
  room: { width: 400, length: 500, height: 250 },
  speakers: [{ x: 100, y: 80, toe: 0 }],
  seat: { x: 200, y: 480 },
};

describe("room acoustics", () => {
  it("finds the lowest standing waves and what they do at the seat", () => {
    const modes = roomModes(layout, null);
    expect(modes.map((m) => [m.direction, m.n, m.hz])).toEqual([
      ["length", 1, 34],
      ["width", 1, 43],
      ["length", 2, 69],
      ["height", 1, 69],
      ["width", 2, 86],
      ["height", 2, 137],
    ]);
    // the middle of the width, and close to the wall behind
    expect(modes[1].effect).toBe("missing");
    expect(modes[0].effect).toBe("boom");
    expect(roomModes(layout, 60)[0].effect).toBe("silent");
    expect(
      roomModes({ ...layout, room: { width: 400, length: 500 } }, null),
    ).toHaveLength(4);
  });

  it("tells when two directions are nearly alike", () => {
    expect(alikeDirections(layout.room)).toBeNull();
    expect(alikeDirections({ width: 400, length: 410 })).toEqual([
      "width",
      "length",
    ]);
  });

  it("finds where the wall behind cancels", () => {
    const box = resolveSpeaker({
      own: { name: "", type: "floorstander", depth: 40 },
    })!;
    expect(rearCancellation(layout, box)).toBe(86); // 343 / (4 * 1.0)
    const open = resolveSpeaker({ own: { name: "", type: "open-baffle" } })!;
    expect(rearCancellation(layout, open)).toBe(214); // 343 / (2 * 0.8)
  });

  it("estimates where an open baffle starts to fall off", () => {
    expect(baffleBassHz(50)).toBe(117);
    expect(baffleBassHz(0)).toBeNull();
  });

  it("points out the measured peaks and dips the calculation explains", () => {
    const bump = (f: number, at: number, db: number) =>
      db * Math.exp(-((Math.log2(f / at) / 0.12) ** 2));
    const db = RESPONSE_FREQS.map(
      (f) => bump(f, 34, 8) + bump(f, 88, -9) + bump(f, 5000, 9),
    );
    const features = bassFeatures(RESPONSE_FREQS, db);
    expect(features).toHaveLength(2);
    const modes = roomModes(layout, null);
    expect(modeInMeasurement(modes[0], features)!.hz).toBeCloseTo(34, -1);
    expect(modeInMeasurement(modes[2], features)).toBeNull();
    expect(cancellationInMeasurement(86, features)!.db).toBeLessThan(0);
    expect(bassFeatures(RESPONSE_FREQS, db, [60, 400])).toHaveLength(1);
  });
});
