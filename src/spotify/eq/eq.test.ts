import { describe, expect, it } from "vitest";
import { parseApoConfig, apoShelf, toApoConfig } from "./apoImport";
import {
  bandResponse,
  coefficients,
  expandBands,
  graphicGain,
  logFreqs,
  magnitudeDb,
  totalResponse,
} from "./biquad";
import { chainPeak, safePreamp } from "./chain";
import { newBand, usesEars, type EqModel } from "./model";
import { exportPresets, fixMove, importPresets, SOUND_FIXES } from "./presets";

// Equalizer APO 1.4.2's BiQuad (filters/BiQuad.cpp + BiQuadFilter.cpp), ported for reference.
interface ApoRef {
  type: "LS" | "HS";
  gain: number;
  freq: number;
  val: number;
  isS: boolean;
  corner: boolean;
}
function apoBiquadDb(
  { type, gain, freq, val, isS, corner }: ApoRef,
  f: number,
  fs = 48000,
) {
  let bq = freq;
  if (corner) {
    let s = val;
    if (!isS) {
      const a = 10 ** (gain / 40);
      s = 1 / ((1 / (val * val) - 2) / (a + 1 / a) + 1);
    }
    const k = 10 ** (Math.abs(gain) / 80 / s);
    bq = type === "LS" ? bq * k : bq / k;
  }
  const A = 10 ** (gain / 40);
  const w = (2 * Math.PI * bq) / fs;
  const sn = Math.sin(w);
  const cs = Math.cos(w);
  const alpha = !isS
    ? sn / (2 * val)
    : (sn / 2) * Math.sqrt((A + 1 / A) * (1 / val - 1) + 2);
  const beta = 2 * Math.sqrt(A) * alpha;
  let b0, b1, b2, a0, a1, a2;
  if (type === "LS") {
    b0 = A * (A + 1 - (A - 1) * cs + beta);
    b1 = 2 * A * (A - 1 - (A + 1) * cs);
    b2 = A * (A + 1 - (A - 1) * cs - beta);
    a0 = A + 1 + (A - 1) * cs + beta;
    a1 = -2 * (A - 1 + (A + 1) * cs);
    a2 = A + 1 + (A - 1) * cs - beta;
  } else {
    b0 = A * (A + 1 + (A - 1) * cs + beta);
    b1 = -2 * A * (A - 1 + (A + 1) * cs);
    b2 = A * (A + 1 + (A - 1) * cs - beta);
    a0 = A + 1 - (A - 1) * cs + beta;
    a1 = 2 * (A - 1 - (A + 1) * cs);
    a2 = A + 1 - (A - 1) * cs - beta;
  }
  return magnitudeDb(
    { b0: b0 / a0, b1: b1 / a0, b2: b2 / a0, a1: a1 / a0, a2: a2 / a0 },
    f,
    fs,
  );
}

const FREQS = logFreqs(60);

describe("filter math", () => {
  it("peaks hit their gain at the centre, cuts are -3 dB at the corner", () => {
    for (const gain of [-12, -3, 3, 12]) {
      expect(
        magnitudeDb(coefficients({ type: "PK", freq: 1000, gain, q: 1 }), 1000),
      ).toBeCloseTo(gain, 6);
    }
    expect(
      magnitudeDb(
        coefficients({ type: "HP", freq: 80, gain: 0, q: Math.SQRT1_2 }),
        80,
      ),
    ).toBeCloseTo(-3.01, 1);
    expect(
      magnitudeDb(
        coefficients({ type: "BP", freq: 1000, gain: 0, q: 2 }),
        1000,
      ),
    ).toBeCloseTo(0, 6);
    const ap = coefficients({ type: "AP", freq: 500, gain: 0, q: 0.7 });
    for (const f of [20, 500, 20000])
      expect(magnitudeDb(ap, f)).toBeCloseTo(0, 6);
  });

  it("steep cuts are Butterworth sections: -3 dB at the corner, the slope per octave", () => {
    for (const slope of [24, 36, 48]) {
      const band = { ...newBand(100, "HP"), slope };
      expect(expandBands([band])).toHaveLength(slope / 12);
      expect(bandResponse(band, [100])[0]).toBeCloseTo(-3.01, 1);
      expect(Math.abs(bandResponse(band, [25])[0] + 2 * slope)).toBeLessThan(
        1.5,
      );
    }
  });
});

describe("APO import", () => {
  it("reads shelves (LS/HS/LSC/HSC, Q or slope) as the same curve Equalizer APO plays", () => {
    const cases: [string, ApoRef][] = [
      [
        "Filter: ON LS Fc 100 Hz Gain 6 dB",
        { type: "LS", gain: 6, freq: 100, val: 0.9, isS: true, corner: false },
      ],
      [
        "Filter: ON HS 12dB Fc 6000 Hz Gain 3 dB",
        { type: "HS", gain: 3, freq: 6000, val: 1, isS: true, corner: true },
      ],
      [
        "Filter: ON LS Fc 90 Hz Gain -5 dB Q 0.71",
        { type: "LS", gain: -5, freq: 90, val: 0.71, isS: false, corner: true },
      ],
      [
        "Filter: ON LSC 6dB Fc 150 Hz Gain 4 dB",
        { type: "LS", gain: 4, freq: 150, val: 0.5, isS: true, corner: false },
      ],
    ];
    for (const [line, ref] of cases) {
      const { model, skipped } = parseApoConfig(line);
      expect(skipped).toHaveLength(0);
      const diff = Math.max(
        ...FREQS.map((f) =>
          Math.abs(bandResponse(model.bands[0], [f])[0] - apoBiquadDb(ref, f)),
        ),
      );
      expect(diff).toBeLessThan(0.01);
    }
    expect(apoShelf({ type: "LS", freq: 100, gain: 20, slope: 48 })).toBeNull();
  });

  it("imports LSC/HSC with Q and HPQ/LPQ without gain", () => {
    const { model, skipped } = parseApoConfig(
      "Preamp: -6.2 dB\nFilter: ON LSC Fc 105.0 Hz Gain 4.0 dB Q 0.707\nFilter: ON HSC Fc 9000 Hz Gain -2 dB Q 0.7\nFilter 3: OFF HPQ Fc 30 Hz Q 0.5\nFilter: ON LPQ Fc 18000 Hz Q 0.707",
    );
    expect(skipped).toHaveLength(0);
    expect(model.preamp).toBe(-6.2);
    expect(
      model.bands.map((b) => [b.type, b.freq, b.gain, b.q, b.enabled]),
    ).toEqual([
      ["LSC", 105, 4, 0.707, true],
      ["HSC", 9000, -2, 0.7, true],
      ["HP", 30, 0, 0.5, false],
      ["LP", 18000, 0, 0.707, true],
    ]);
  });

  it("reads Peace and REW numbers, per-ear sections and preamps, and lists what it skips", () => {
    const { model, skipped } = parseApoConfig(
      [
        "Device: Speakers",
        "Preamp: -3,5 dB",
        "Filter 1: ON PK Fc 1.000 Hz Gain -2,5 dB Q 1,41",
        "Channel: L",
        "Preamp: -1 dB",
        "Filter: ON PK Fc 2000 Hz Gain -4 dB Q 2",
        "Channel: 2",
        "Filter: ON PK Fc 3000 Hz Gain 3 dB Q 1",
        "Channel: C SUB",
        "Filter: ON PK Fc 50 Hz Gain 6 dB Q 1",
        "Channel: all",
        "Copy: L=R",
        "Delay: 10 ms",
        "Filter: ON IIR Order 2 Coefficients 1 0 0 1 0 0",
        "If: sampleRate == 48000",
        "Device: Headphones",
        "Filter: ON PK Fc 3000 Hz Gain 5 dB Q 1",
      ].join("\n"),
    );
    expect(model.preamp).toBe(-3.5);
    expect(model.earPreamp).toEqual({ L: -1 });
    expect(model.bands.map((b) => [b.freq, b.channel ?? "all"])).toEqual([
      [1000, "all"],
      [2000, "L"],
      [3000, "R"],
    ]);
    expect(usesEars(model)).toBe(true);
    expect(skipped.map((s) => s.reason)).toEqual([
      "other_channels",
      "cmd_copy",
      "cmd_delay",
      "unknown_type",
      "cmd_if",
      "multiple_devices",
    ]);
  });

  it("keeps GraphicEQ as the exact curve and round-trips through the export", () => {
    const { model } = parseApoConfig(
      "Preamp: -3 dB\nGraphicEQ: 25 0; 40 0; 63 4; 100 2; 160 0; 250 -2; 400 0",
    );
    expect(model.graphic).toHaveLength(7);
    expect(graphicGain(model.graphic, 63)).toBe(4);
    expect(graphicGain(model.graphic, Math.sqrt(63 * 100))).toBeCloseTo(3, 9);
    expect(totalResponse(model, [63])[0]).toBeCloseTo(1, 9);
    expect(parseApoConfig(toApoConfig(model)).model.graphic).toEqual(
      model.graphic,
    );
    expect(
      parseApoConfig("GraphicEQ: 100 2; 1000 2\nGraphicEQ: 100 1; 1000 -1")
        .model.graphic,
    ).toEqual([
      [100, 3],
      [1000, 1],
    ]);
  });

  it("exports per-ear bands and preamps that import back the same", () => {
    const { model } = parseApoConfig(
      "Preamp: -2 dB\nFilter: ON PK Fc 100 Hz Gain 2 dB Q 1\nChannel: R\nPreamp: -1.5 dB\nFilter: ON PK Fc 3000 Hz Gain 3 dB Q 1\nChannel: all",
    );
    const again = parseApoConfig(toApoConfig(model)).model;
    expect(again.earPreamp).toEqual({ R: -1.5 });
    expect(again.bands.map((b) => [b.freq, b.channel ?? "all"])).toEqual([
      [100, "all"],
      [3000, "R"],
    ]);
  });
});

describe("headroom and presets", () => {
  const boost: EqModel = {
    enabled: true,
    preamp: 0,
    bands: [{ ...newBand(100), gain: 6 }],
  };

  it("Auto preamp keeps the chain below 0 dB, on both ears", () => {
    expect(safePreamp(boost)).toBeLessThanOrEqual(-6.5);
    const right: EqModel = {
      ...boost,
      bands: [{ ...boost.bands[0], channel: "R" }],
    };
    expect(chainPeak(right)).toBeGreaterThan(5.9);
  });

  it("'Lyder det forkert?' adjusts a nearby band of the same type or adds one", () => {
    const harsh = SOUND_FIXES.find((f) => f.id === "harsh")!.move;
    const model: EqModel = {
      enabled: true,
      preamp: 0,
      bands: [{ ...newBand(3000), gain: -1 }],
    };
    const once = fixMove(model, harsh);
    expect(once.bands).toHaveLength(1);
    expect(once.bands[0].gain).toBe(-4);
    expect(model.bands[0].gain).toBe(-1);
    let far = model;
    for (let i = 0; i < 6; i++) far = fixMove(far, harsh);
    expect(far.bands[0].gain).toBe(-12);
    expect(
      fixMove(model, SOUND_FIXES.find((f) => f.id === "dull")!.move).bands[1]
        .type,
    ).toBe("HSC");
  });

  it("preset files export and import, with free names for clashes", () => {
    const file = exportPresets({
      Stue: { ...boost, earPreamp: { L: -1 }, loudness: 3 },
    });
    const { presets, added } = importPresets({ Stue: boost }, file);
    expect(added).toEqual(["Stue (2)"]);
    expect(presets["Stue (2)"].bands[0].gain).toBe(6);
    expect(presets["Stue (2)"].earPreamp).toEqual({ L: -1 });
    expect(presets["Stue (2)"].loudness).toBe(3);
    expect(() => importPresets({}, '{"type":"other"}')).toThrow();
  });
});

describe("MA's own APO import", () => {
  it("knows LSC/HSC and gets a gain for cuts written without one", async () => {
    const { APO_EXTRA_TYPES, withApoGain } = await import("./apoLine");
    expect(Object.keys(APO_EXTRA_TYPES)).toEqual(["LSC", "HSC"]);
    expect(withApoGain("Filter: ON HPQ Fc 30.0 Hz Q 0.707")).toBe(
      "Filter: ON HPQ Fc 30.0 Hz Gain 0 dB Q 0.707",
    );
    expect(withApoGain("Filter: ON LSC Fc 105.0 Hz Gain 4.0 dB Q 0.707")).toBe(
      "Filter: ON LSC Fc 105.0 Hz Gain 4.0 dB Q 0.707",
    );
    const pattern =
      /Filter(?:\s+\d+)?:\s+(ON|OFF)\s+(\w+)\s+(?:Fc\s+)?(\d+\.?\d*)\s*(?:Hz)?\s+(?:Gain\s+)?(-?\d+\.?\d*)\s+dB\s+(?:(?:Q\s+)?(\d+\.?\d*)|(?:BW\s+Oct\s+)(\d+\.?\d*))/;
    expect(
      withApoGain("Filter: ON LPQ Fc 18000 Hz Q 0.5")
        .match(pattern)
        ?.slice(2, 6),
    ).toEqual(["LPQ", "18000", "0", "0.5"]);
  });
});
