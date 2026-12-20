import { PlaybackState } from "@/plugins/api/interfaces";
import { describe, expect, it } from "vitest";
import { bandResponse } from "../biquad";
import { newBand } from "../model";
import { outputProtocol } from "../../../tests/fixtures/outputProtocol";
import {
  analyse,
  measureProblem,
  normalise,
  oddPosition,
  RESPONSE_FREQS,
  soundBeforeSweep,
  trustedRange,
  trustOf,
} from "./analysis";
import { autoFit, defaultRange, FIT_RANGES, holes } from "./autofit";
import { atLevelOf, checkScore } from "./check";
import { compareCurves, conclusion } from "./compare";
import { deviceName } from "./device";
import {
  correctedDb,
  deriveProfile,
  deviceKey,
  sharedSigns,
} from "./micProfile";
import { logSweep } from "./sweep";
import { sessionAlive, wakeNeed } from "./wake";

const at = (f: number) => RESPONSE_FREQS.findIndex((x) => x >= f);
const response = (...bands: [number, number, number][]) =>
  RESPONSE_FREQS.map((_, i) =>
    bands.reduce((s, [freq, gain, q]) => s + BANDS(freq, gain, q)[i], 0),
  );
const cache = new Map<string, number[]>();
function BANDS(freq: number, gain: number, q: number) {
  const key = `${freq}/${gain}/${q}`;
  if (!cache.has(key))
    cache.set(key, bandResponse({ ...newBand(freq), gain, q }, RESPONSE_FREQS));
  return cache.get(key)!;
}
const add = (a: number[], b: number[]) => a.map((v, i) => v + b[i]);
/** a phone: falling treble and a peak of its own */
const PHONE = add(
  response([226, 6, 3]),
  RESPONSE_FREQS.map((f) => (f > 3000 ? -4 * Math.log2(f / 3000) : 0)),
);
const ROOMS = [
  response([48, 9, 4], [130, -5, 3], [420, 4, 4]),
  response([75, 8, 4], [320, -5, 3], [700, 3, 3]),
  response([95, 10, 4], [160, 6, 5], [1200, -3, 2]),
];

describe("correction range", () => {
  const room = add(ROOMS[0], PHONE);

  it("leaves everything above the limit alone", () => {
    for (const maxHz of [FIT_RANGES.bass, FIT_RANGES.mid]) {
      const fit = autoFit(room, { kind: "house", maxHz });
      expect(fit.bands.length).toBeGreaterThan(0);
      expect(Math.max(...fit.bands.map((b) => b.freq))).toBeLessThanOrEqual(
        maxHz,
      );
      RESPONSE_FREQS.forEach((f, i) => {
        if (f > maxHz * 1.5)
          expect(Math.abs(fit.predicted[i] - room[i])).toBeLessThan(0.5);
      });
    }
    const full = autoFit(room, { kind: "house" });
    expect(full.bands.some((b) => b.freq > 2000)).toBe(true);
  });

  it("is careful without a trusted microphone", () => {
    expect(defaultRange(false)).toBe("mid");
    expect(defaultRange(true)).toBe("full");
  });

  it("stays inside what stood clear of the noise", () => {
    const fit = autoFit(room, { kind: "flat", trusted: [70, 800] });
    for (const b of fit.bands) {
      expect(b.freq).toBeLessThanOrEqual(800);
      if (b.gain > 0) expect(b.freq).toBeGreaterThanOrEqual(70);
    }
  });

  it("does not fill a narrow, deep hole", () => {
    const hole = add(response([60, 6, 3]), response([180, -18, 6]));
    expect(holes(hole)[at(180)]).toBe(true);
    expect(holes(hole)[at(60)]).toBe(false);
    const fit = autoFit(hole, { kind: "flat", maxHz: 1000 });
    expect(fit.hole).toBeGreaterThan(160);
    expect(fit.hole).toBeLessThan(200);
    const boost = fit.predicted[at(180)] - hole[at(180)];
    expect(boost).toBeLessThan(1);
  });
});

describe("trust in a measurement", () => {
  it("finds the range that stands clear of the noise", () => {
    const clear = RESPONSE_FREQS.map((f) =>
      f < 60 || f > 9000 ? 2 : f > 300 && f < 320 ? 3 : 35,
    );
    const [lo, hi] = trustedRange(clear);
    expect(lo).toBeGreaterThanOrEqual(58);
    expect(lo).toBeLessThan(66);
    expect(hi).toBeGreaterThan(8300);
    expect(hi).toBeLessThanOrEqual(9000);
    expect(trustedRange(clear.map(() => 40))).toEqual([20, 20000]);
  });

  it("points out the position that does not fit", () => {
    const near = [0, 1, 2].map((n) =>
      add(ROOMS[0], response([90 + 40 * n, 3, 5])),
    );
    expect(oddPosition(near)).toBeNull();
    const odd = add(
      ROOMS[0],
      RESPONSE_FREQS.map((f) => -5 * Math.log2(f / 600)),
    );
    expect(oddPosition([near[0], odd, near[2]])).toBe(1);
    expect(oddPosition([near[0], odd])).toBeNull();
  });

  it("is told in one word", () => {
    expect(trustOf(3, 1.5, [40, 12000], 50)).toBe("good");
    expect(trustOf(1, 0, [40, 12000], 50)).toBe("few");
    expect(trustOf(5, 4, [40, 12000], 50)).toBe("uneven");
    expect(trustOf(5, 1, [150, 12000], 50)).toBe("noise");
    // a small speaker has no deep bass to hear
    expect(trustOf(5, 1, [110, 12000], 115)).toBe("good");
  });

  it("tells a noisy room from a quiet speaker", () => {
    const check = { peakDb: -20, clipped: false };
    expect(measureProblem(check, 20, true)).toBe("noisy");
    expect(measureProblem(check, 20, false)).toBe("too_quiet");
    expect(measureProblem(check, 40, true)).toBeNull();
  });
});

describe("a chime before the sweep", () => {
  const FS = 16000;
  const SWEEP_AT = 2.5;
  const sweep = logSweep(FS);
  const record = (chime: number) => {
    const out = new Float64Array(FS * 13);
    let seed = 1;
    for (let i = 0; i < out.length; i++) {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      out[i] = (seed / 2147483648 - 0.5) * 0.002;
    }
    sweep.forEach((v, i) => (out[FS * SWEEP_AT + i] += v * 0.5));
    for (let i = 0; i < FS * 0.6; i++)
      out[FS + i] += chime * Math.sin((2 * Math.PI * 660 * i) / FS);
    return out;
  };
  it("is heard, a quiet room is not", () => {
    expect(soundBeforeSweep(record(0.05), SWEEP_AT, 9, FS)).toBe(true);
    expect(soundBeforeSweep(record(0), SWEEP_AT, 9, FS)).toBe(false);
    // with no time before the sweep there is nothing to judge
    expect(soundBeforeSweep(record(0.05), 0.2, 9, FS)).toBe(false);
  });
  it("is part of the analysis, which also knows how clear each note was", () => {
    const a = analyse(record(0.05), sweep, FS);
    expect(a.earlySound).toBe(true);
    expect(a.delayS).toBeCloseTo(SWEEP_AT, 1);
    expect(a.clear[at(1000)]).toBeGreaterThan(20);
  });
});

describe("waking a speaker", () => {
  const cast = outputProtocol({
    output_protocol_id: "cast",
    protocol_domain: "chromecast",
    is_native: false,
    available: true,
    priority: 20,
    derived_from: null,
  });
  const airplay = {
    ...cast,
    output_protocol_id: "air",
    protocol_domain: "airplay",
    priority: 10,
  };
  const onCast = {
    ...cast,
    output_protocol_id: "sp",
    protocol_domain: "sendspin",
    priority: 5,
    derived_from: "cast",
  };
  const need = (
    outputs: (typeof cast)[],
    active: string | null = null,
    domain = "x",
    preferred?: string,
  ) =>
    wakeNeed(
      { output_protocols: outputs, active_output_protocol: active },
      domain,
      preferred,
    );

  it("is needed when the sound goes over Cast, also underneath another output", () => {
    expect(need([{ ...cast, is_native: true }])).toBe("required");
    expect(need([cast, onCast])).toBe("required");
    expect(need([], null, "chromecast")).toBe("required");
    expect(need([cast, airplay], null, "x", "cast")).toBe("required");
    expect(need([cast, airplay], "cast")).toBe("required");
  });
  it("is optional when another output is the likely one, and not offered without Cast", () => {
    expect(need([cast, airplay])).toBe("optional");
    expect(need([cast, { ...airplay, is_native: true, priority: 99 }])).toBe(
      "optional",
    );
    expect(need([airplay])).toBe("none");
    expect(need([airplay, { ...cast, available: false }])).toBe("none");
    expect(need([], null, "sonos")).toBe("none");
  });
  it("lasts while the speaker is paused, and a moment after it went idle", () => {
    expect(sessionAlive(PlaybackState.PAUSED, null, 1e6)).toBe(true);
    expect(sessionAlive(PlaybackState.IDLE, 1000, 4000)).toBe(true);
    expect(sessionAlive(PlaybackState.IDLE, 1000, 8000)).toBe(false);
    expect(sessionAlive(undefined, null, 0)).toBe(false);
  });
});

describe("comparing", () => {
  it("separates the microphone from the room", () => {
    const phone = add(ROOMS[0], PHONE);
    const same = compareCurves([ROOMS[0], ROOMS[0].map((v) => v + 7)]);
    expect(same.map((b) => b.agreement)).toEqual(["same", "same", "same"]);
    expect(conclusion(same, true)).toBe("agree");
    const treble = compareCurves([
      ROOMS[0],
      add(
        ROOMS[0],
        RESPONSE_FREQS.map((f) => (f > 3000 ? -6 : 0)),
      ),
    ]);
    expect(treble[2].agreement).toBe("differ");
    expect(conclusion(treble, true)).toBe("mic");
    const rooms = compareCurves([phone, add(ROOMS[1], PHONE)]);
    expect(rooms[0].agreement).toBe("differ");
    expect(rooms[2].agreement).toBe("same");
    expect(conclusion(rooms, false)).toBe("rooms");
    expect(conclusion(rooms, true)).toBe("spot");
    expect(rooms[0].worst.db).toBeGreaterThan(8);
  });
});

describe("microphone", () => {
  const measured = { device: " iPhone ", calibrated: false };

  it("gets its broad error from a calibrated one in the same spot", () => {
    const drop = RESPONSE_FREQS.map((f) =>
      f > 2000 ? -3 * Math.log2(f / 2000) : 0,
    );
    const result = deriveProfile(add(ROOMS[0], drop), ROOMS[0]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const mics = {
      [deviceKey("iPhone")]: { points: result.points, date: "", enabled: true },
    };
    // used in another room it takes the same error out
    const there = normalise(
      correctedDb({ ...measured, db: add(ROOMS[1], drop) }, mics),
    );
    const want = normalise(ROOMS[1]);
    RESPONSE_FREQS.forEach((f, i) => {
      if (f > 60 && f < 14000)
        expect(Math.abs(there[i] - want[i])).toBeLessThan(1);
    });
    const db = ROOMS[1];
    expect(correctedDb({ ...measured, db, calibrated: true }, mics)).toBe(db);
    const off = { iphone: { ...mics.iphone, enabled: false } };
    expect(correctedDb({ ...measured, db }, off)).toBe(db);
    expect(correctedDb({ ...measured, device: "", db }, mics)).toBe(db);
  });

  it("is not derived from two different spots", () => {
    const other = add(
      ROOMS[0],
      response(
        [70, 12, 8],
        [110, -12, 8],
        [180, 12, 8],
        [300, -12, 8],
        [500, 11, 8],
        [800, -11, 8],
        [1300, 10, 8],
        [2100, -10, 8],
      ),
    );
    expect(deriveProfile(other, ROOMS[0]).ok).toBe(false);
  });

  it("is suspected when three rooms share a peak and the treble", () => {
    // the treble falls a little in any room, also with a good microphone
    const real = ROOMS.map((r) =>
      add(
        r,
        RESPONSE_FREQS.map((f) => (f > 1000 ? -Math.log2(f / 1000) : 0)),
      ),
    );
    const signs = sharedSigns(real.map((r) => add(r, PHONE)));
    expect(signs.peak!.freq).toBeGreaterThan(210);
    expect(signs.peak!.freq).toBeLessThan(245);
    // a ceiling could give it as well
    expect(signs.peak!.ceiling).toBe(true);
    expect(signs.trebleDrop).toBeGreaterThan(4);
    expect(sharedSigns(real)).toEqual({ peak: null, trebleDrop: null });
    expect(
      sharedSigns(ROOMS.slice(0, 2).map((r) => add(r, PHONE))).peak,
    ).toBeNull();
  });

  it("gets a name", () => {
    const nav = (userAgent: string, maxTouchPoints = 0) =>
      deviceName({ userAgent, maxTouchPoints });
    expect(nav("Mozilla/5.0 (iPhone; CPU iPhone OS 19_0)", 5)).toBe("iPhone");
    expect(nav("Mozilla/5.0 (Macintosh; Intel Mac OS X)", 5)).toBe("iPad");
    expect(nav("Mozilla/5.0 (Macintosh; Intel Mac OS X)")).toBe("");
    expect(nav("Mozilla/5.0 (Linux; Android 16)", 5)).toBe("Android");
  });
});

describe("checking a correction", () => {
  const before = add(ROOMS[0], response([100, 6, 4]));

  it("gives one number for the bass, whatever the volume or a wanted tilt", () => {
    const halved = before.map((v) => v / 2);
    expect(checkScore(before, halved)!.percent).toBe(50);
    expect(checkScore(before, before)!.percent).toBe(0);
    const tilted = halved.map((v, i) => v - Math.log2(RESPONSE_FREQS[i] / 100));
    expect(checkScore(before, tilted)!.percent).toBe(50);
    expect(
      checkScore(
        before,
        before.map((v) => v * 1.5),
      )!.percent,
    ).toBe(-50);
  });
  it("does not judge a speaker without bass", () => {
    const tiny = RESPONSE_FREQS.map((f) =>
      f < 400 ? -24 * Math.log2(400 / f) : 0,
    );
    expect(checkScore(tiny, tiny)).toBeNull();
  });
  it("puts curves at the same level", () => {
    const louder = before.map((v) => v + 9);
    atLevelOf(louder, before).forEach((v, i) =>
      expect(v).toBeCloseTo(before[i], 6),
    );
  });
});
