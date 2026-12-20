// @vitest-environment node
// The whole way from the measurement file through a player, a room and a microphone to the
// curve and its verdict, against the response the room really has. Claude AI, 2026-12-20.
import { describe, expect, it, vi } from "vitest";
import {
  analyse,
  normalise,
  trustedRange,
  trustOf,
  type Analysis,
} from "../measure/analysis";
import { lowerLimit } from "../measure/autofit";
import { deriveProfile, sharedSigns } from "../measure/micProfile";
import { checkScore } from "../measure/check";
import { noticeablePercent } from "../measure/compare";
import { logSweep } from "../measure/sweep";
import {
  analogDb,
  FS,
  MICS,
  path,
  ROOMS,
  SPEAKERS,
  spots,
  through,
  together,
  type Path,
  type Section,
} from "./acoustics";
import {
  addNoise,
  hear,
  resample,
  type Noise,
  type Playback,
} from "./recording";
import {
  BANDS,
  FREQS,
  level,
  meanIn,
  measured,
  measuredOne,
  minus,
  rmsIn,
  SETS,
} from "./judge";

// a busy machine may take its time
vi.setConfig({ testTimeout: 30_000 });

const { living, hall } = ROOMS;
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

describe("a measurement", () => {
  it("shows the room as it is", () => {
    const a = analyse(base, sweep, FS);
    const e = errors(a, room);
    expect(e.deep).toBeLessThan(0.6);
    expect(e.bass).toBeLessThan(0.6);
    expect(Math.max(e.low, e.mid, e.treble)).toBeLessThan(0.2);
    expect(a.problem).toBeNull();
    expect(a.earlySound).toBe(false);
    expect(verdict(a)).toBe("good");
  });

  it("does not mind a phone at 44.1 kHz, another clock and a slow start", () => {
    const heard = resample(hear(room, { late: 2.6, ppm: 150 }), FS, 44100);
    const a = analyse(addNoise(heard, "hiss", -68), logSweep(44100), 44100);
    const e = errors(a, room);
    expect(Math.max(...Object.values(e))).toBeLessThan(0.8);
    expect(a.delayS).toBeCloseTo(2.61, 1);
    expect(verdict(a)).toBe("good");
  });

  const other = path(living, SPEAKERS.small, [3.9, 2.2, 1], 5, [0.6, 3.1, 0.9]);
  it("hears two speakers of a pair as one sound, also a few ms apart", () => {
    const both = together(other, room, 0.003);
    const e = errors(analyse(quiet(both), sweep, FS), both);
    expect(Math.max(...Object.values(e))).toBeLessThan(0.8);
  });
  const disturbed: [Noise, number, Partial<typeof BANDS>][] = [
    ["hiss", -42, BANDS],
    ["hum", -46, { bass: BANDS.bass, low: BANDS.low, mid: BANDS.mid }],
    ["speech", -42, BANDS],
  ];
  it.each(disturbed)("stands %s at %i dBFS", (kind, db, bands) => {
    const a = analyse(addNoise(base, kind, db), sweep, FS);
    const e = errors(a, room);
    for (const band of Object.keys(bands) as (keyof typeof BANDS)[])
      expect(e[band]).toBeLessThan(1.2);
    expect(a.problem).toBeNull();
  });
});

describe("the microphone", () => {
  it("is told from the room by a calibrated one next to it", () => {
    const spot = hall.seat;
    const phone = measuredOne(
      through(path(hall, SPEAKERS.large, [...spot], 3), MICS.phone),
    );
    const other = measuredOne(
      path(hall, SPEAKERS.large, [spot[0] + 0.02, spot[1] + 0.02, spot[2]], 3),
    );
    const r = deriveProfile(phone, other);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const middle = meanIn(
      FREQS.map((f) => analogDb(MICS.phone as Section[], f)),
      200,
      2000,
    );
    for (const [f, db] of r.points.filter(([f]) => f >= 80 && f <= 10000))
      expect(
        Math.abs(db - (analogDb(MICS.phone as Section[], f) - middle)),
      ).toBeLessThan(1.6);
  });

  // rooms of about the same height share the third standing wave between floor and ceiling
  // (3 x 343 / (2 x 2.4) = 214 Hz), and the treble falls in all rooms
  it("is not blamed for what rooms share", () => {
    for (const { rooms, speakers } of SETS)
      for (const speaker of speakers) {
        const all = rooms.map((r) => normalise(measured(r, speaker, "flat")));
        for (let i = 0; i + 2 < all.length; i++) {
          const signs = sharedSigns(all.slice(i, i + 3));
          expect(signs.peak?.ceiling ?? true).toBe(true);
          expect(signs.trebleDrop).toBeNull();
        }
      }
  });
  it("is blamed for a peak no ceiling gives", () => {
    const bump = FREQS.map((f) =>
      analogDb([{ type: "PK", freq: 900, gain: 7, q: 3 }], f),
    );
    const rooms = SETS[0].rooms
      .slice(0, 3)
      .map((r) => measured(r, "small", "flat").map((v, i) => v + bump[i]));
    expect(sharedSigns(rooms).peak).toMatchObject({ ceiling: false });
  });
});

describe("measuring again", () => {
  const seats = (dx: number) =>
    [0, 1, 2].map((i) =>
      measuredOne(
        path(
          living,
          SPEAKERS.small,
          [3.7 + 0.2 * i + dx, 2.1 + 0.15 * i - dx, 1 + dx / 2],
          20 + i,
        ),
      ),
    );
  const average = (all: number[][]) =>
    normalise(
      all[0].map(
        (_, i) =>
          10 * Math.log10(all.reduce((s, r) => s + 10 ** (r[i] / 10), 0) / 3),
      ),
    );
  it("in the same spots within 5 cm says that nothing changed", () => {
    const s = checkScore(average(seats(0)), average(seats(0.05)))!;
    expect(Math.abs(s.percent)).toBeLessThanOrEqual(10);
  });
  it("in other spots of the same seat does not say the bass got better or worse", () => {
    const at = spots(hall, 24, 0.35, 55).map((x, i) =>
      measuredOne(path(hall, SPEAKERS.large, x, i)),
    );
    const groups = Array.from({ length: 8 }, (_, i) =>
      average(at.slice(i * 3, i * 3 + 3)),
    );
    const wrong = groups
      .slice(1)
      .filter(
        (g, i) =>
          Math.abs(checkScore(groups[i], g)!.percent) >= noticeablePercent(3),
      );
    expect(wrong.length).toBeLessThanOrEqual(1);
  });
});
