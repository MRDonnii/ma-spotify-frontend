// @vitest-environment node
// The filters: what is drawn, what the bench's own formulas say and what Music Assistant's
// server makes of the same bands (serverFilters.json is the output of its helpers/dsp.py for
// the bands in SENT). Claude AI, 2026-12-20.
import { describe, expect, it } from "vitest";
import {
  AudioChannel,
  DSPFilterType,
  HighLowPassMode,
  type DSPConfig,
  type DSPFilter,
} from "@/plugins/api/interfaces";
import { bandResponse } from "../biquad";
import { chainResponse } from "../chain";
import { toParametricEq } from "../maDsp";
import { dspResponse } from "../measure/dspResponse";
import { newBand, type EqBand, type EqModel } from "../model";
import { withTone } from "../tone";
import { analogDb, digitalDb, type Section } from "./acoustics";
import server from "./serverFilters.json";

const FREQS = Array.from(
  { length: 120 },
  (_, i) => 20 * Math.pow(900, i / 119),
);
const worst = (a: number[], b: number[]) =>
  Math.max(...a.map((v, i) => Math.abs(v - b[i])));

const band = (
  type: EqBand["type"],
  freq: number,
  gain: number,
  q: number,
  channel?: "L" | "R",
): EqBand => ({
  ...newBand(freq, type),
  gain,
  q,
  ...(channel ? { channel } : {}),
});
/** The bands the server's output was made from. */
const SENT: EqBand[] = [
  band("PK", 47.3, -8.2, 4.5),
  band("PK", 225, 3, 0.7, "L"),
  band("LSC", 120, 4, 0.6),
  band("HSC", 6000, -2, 0.6, "R"),
  band("HP", 52, 0, 0.7071),
  band("LP", 14000, 0, 0.7071),
  band("NO", 100, 0, 8),
  band("PK", 12000, 3, 1.5),
];
const asSection = (b: EqBand) => b as Section;

/** The level of one "biquad=b0=...:a2=..." at a frequency. */
function played(text: string, f: number, fs: number): number {
  const c = Object.fromEntries(
    [...text.matchAll(/([ab][012])=(-?[\d.e-]+)/g)].map((m) => [m[1], +m[2]]),
  );
  const w = (2 * Math.PI * f) / fs;
  const size = (p: string) =>
    (c[`${p}0`] + c[`${p}1`] * Math.cos(w) + c[`${p}2`] * Math.cos(2 * w)) **
      2 +
    (c[`${p}1`] * Math.sin(w) + c[`${p}2`] * Math.sin(2 * w)) ** 2;
  return 10 * Math.log10(size("b") / size("a"));
}

describe("the server's filters", () => {
  it("are the ones drawn: type, gain, Q and shelf of every band", () => {
    const out = server["48000"].slice(1);
    SENT.forEach((b, i) => {
      const heard = FREQS.map((f) => played(out[i], f, 48000));
      const at = FREQS.map((_, k) => k).filter((k) => heard[k] > -60);
      const pick = (v: number[]) => at.map((k) => v[k]);
      expect(worst(pick(bandResponse(b, FREQS)), pick(heard))).toBeLessThan(
        0.01,
      );
      expect(
        worst(
          pick(FREQS.map((f) => digitalDb([asSection(b)], f))),
          pick(heard),
        ),
      ).toBeLessThan(0.01);
    });
  });

  it("come in the order sent, after the preamp, each on its own channel", () => {
    const model: EqModel = {
      enabled: true,
      preamp: -3.5,
      earPreamp: { L: -1 },
      bands: SENT,
    };
    const eq = toParametricEq(model);
    expect(eq.bands.map((b) => [b.frequency, b.channel])).toEqual(
      SENT.map((b) => [
        b.freq,
        b.channel === "L"
          ? AudioChannel.FL
          : b.channel === "R"
            ? AudioChannel.FR
            : AudioChannel.ALL,
      ]),
    );
    expect(server["48000"][0]).toBe(`volume=${eq.preamp}dB`);
    expect(
      server["48000"].slice(1).map((t) => /:c=(F[LR])$/.exec(t)?.[1] ?? "ALL"),
    ).toEqual(eq.bands.map((b) => b.channel));
    // one ear's own preamp comes on top of the common one
    expect(eq.per_channel_preamp).toEqual({ FL: -1 });
    const gains = [...server.ear[0].matchAll(/=([\d.]+)\*/g)].map(
      (m) => 20 * Math.log10(+m[1]),
    );
    expect(gains[0]).toBeCloseTo(-4.5, 5);
    expect(gains[1]).toBeCloseTo(-3.5, 5);
  });

  it("sound the same at 44.1 kHz, the very top aside", () => {
    SENT.filter((b) => b.type !== "LP").forEach((b) => {
      const i = SENT.indexOf(b) + 1;
      for (const f of FREQS.filter((x) => x < 12000))
        if (b.type !== "NO")
          expect(
            Math.abs(
              played(server["44100"][i], f, 44100) - bandResponse(b, [f])[0],
            ),
          ).toBeLessThan(0.25);
    });
  });

  it("are known when a speaker's own cut and tone control are taken out", () => {
    const of = (f: DSPFilter) =>
      dspResponse({ enabled: true, filters: [f] } as DSPConfig, FREQS).db;
    const cut = of({
      type: DSPFilterType.HIGH_LOW_PASS,
      enabled: true,
      mode: HighLowPassMode.HIGH_PASS,
      frequency: 60,
      slope: 24,
      channel: AudioChannel.ALL,
    });
    const heard = FREQS.map((f) =>
      server.cut.reduce((s, t) => s + played(t, f, 48000), 0),
    );
    expect(worst(cut, heard)).toBeLessThan(0.02);
    const tone = of({
      type: DSPFilterType.TONE_CONTROL,
      enabled: true,
      bass_level: 3,
      mid_level: 0,
      treble_level: -2,
    });
    // ffmpeg's equalizer is a cookbook peak, Q = frequency / width
    const sections = server.tone.map((t): Section => {
      const [, freq, width, gain] =
        /frequency=(\d+):width=(\d+):width_type=h:gain=(-?\d+)/.exec(t)!;
      return { type: "PK", freq: +freq, gain: +gain, q: +freq / +width };
    });
    expect(
      worst(
        tone,
        FREQS.map((f) => digitalDb(sections, f)),
      ),
    ).toBeLessThan(0.01);
  });

  it.todo(
    "keep a mono track audible with a preamp of its own on one ear (the server asks a mono source for FL and FR)",
  );
});

describe("the bass and treble buttons", () => {
  const bare: EqModel = { enabled: true, preamp: 0, bands: [] };
  /** What a setting does at a frequency, its preamp aside. */
  const does = (
    tone: { bass: number; treble: number; limit?: number },
    f: number,
  ) => {
    const m = withTone(bare, tone);
    return chainResponse(m, [f])[0] - m.preamp;
  };
  it("do what they say, and leave the voices alone", () => {
    for (const db of [-6, -3, 3, 6]) {
      const bass = { bass: db, treble: 0 };
      const treble = { bass: 0, treble: db };
      expect(does(bass, 40) / db).toBeGreaterThan(0.9);
      expect(Math.abs(does(bass, 300))).toBeLessThan(0.2);
      expect(does(treble, 14000) / db).toBeGreaterThan(0.9);
      expect(Math.abs(does(treble, 2000))).toBeLessThan(0.2);
      // by the bench's formulas as well
      const own = analogDb([{ type: "LSC", freq: 80, gain: db, q: 0.7 }], 50);
      expect(Math.abs(does(bass, 50) - own)).toBeLessThan(0.05);
    }
  });
  it("never clip, also at other sample rates", () => {
    for (const limit of [undefined, 30, 60, 100, 140])
      for (const bass of [-6, 6])
        for (const treble of [-6, 6]) {
          const eq = toParametricEq(
            withTone(bare, { bass, treble, ...(limit ? { limit } : {}) }),
          );
          const model = withTone(bare, { bass, treble, limit });
          expect(Math.max(...chainResponse(model))).toBeLessThanOrEqual(0.01);
          expect(eq.preamp).toBe(model.preamp);
        }
  });
  it("lift only what the speaker can play", () => {
    for (const limit of [60, 100, 140]) {
      const tone = { bass: 6, treble: 0, limit };
      expect(does(tone, limit / 3)).toBeLessThan(1.3);
      expect(does(tone, limit * 1.3)).toBeGreaterThan(2);
    }
  });
  it("turn the bass of a small speaker down as well as up", () => {
    const at = 140;
    const down = does({ bass: -6, treble: 0, limit: at }, at);
    expect(down).toBeLessThan(-2);
  });
});
