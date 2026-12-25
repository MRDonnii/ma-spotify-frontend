import {
  AudioChannel,
  DSPFilterType,
  ParametricEQBandType,
  PlayerFeature,
  PlayerType,
  type DSPConfig,
  type ParametricEQFilter,
  type Player,
} from "@/plugins/api/interfaces";
import { describe, expect, it } from "vitest";
import { totalResponse } from "./biquad";
import {
  buildFir,
  encodeWav,
  firMagnitudeDb,
  needsFir,
  speakerDelay,
} from "./fir";
import {
  eqFilter,
  eqStatus,
  effectFilters,
  fromParametricEq,
  mergeDsp,
  toParametricEq,
} from "./maDsp";
import { DEFAULT_EFFECTS, newBand, type EqModel } from "./model";
import { eqCandidates, groupNote } from "./speakers";

const model = (
  bands: EqModel["bands"],
  extra: Partial<EqModel> = {},
): EqModel => ({
  enabled: true,
  preamp: 0,
  bands,
  ...extra,
});

describe("engine choice", () => {
  it("uses MA's parametric_eq unless the EQ needs more", () => {
    expect(needsFir(model([{ ...newBand(100, "HP"), slope: 48 }]))).toBe(false);
    expect(needsFir(model([newBand(500, "AP")]))).toBe(true);
    expect(
      needsFir(
        model([], {
          graphic: [
            [100, 3],
            [1000, 0],
          ],
        }),
      ),
    ).toBe(true);
    expect(
      needsFir(
        model([], {
          speakers: { distL: 200, distR: 250, invertL: false, invertR: false },
        }),
      ),
    ).toBe(true);
    expect(
      needsFir(
        model([], {
          speakers: { distL: 0, distR: 0, invertL: false, invertR: true },
        }),
      ),
    ).toBe(true);
  });

  it("speaker distance delays the nearer speaker", () => {
    expect(speakerDelay(200, 268.6)).toEqual({ channel: "L", ms: 2 });
    expect(speakerDelay(300, 300)).toEqual({ channel: null, ms: 0 });
  });
});

describe("impulse response", () => {
  it("plays the designed curve on each ear, delay and polarity included", () => {
    const m = model(
      [
        { ...newBand(100, "LSC"), gain: 4, q: 0.7 },
        { ...newBand(2000), gain: -3, q: 2, channel: "R" },
        newBand(800, "AP"),
        { ...newBand(30, "HP"), slope: 24 },
      ],
      {
        preamp: -4,
        speakers: { distL: 300, distR: 334.3, invertL: false, invertR: true },
      },
    );
    const fir = buildFir(m);
    expect(fir.channels).toHaveLength(2);
    const ears = ["L", "R"] as const;
    for (let c = 0; c < 2; c++) {
      for (const f of [40, 100, 1000, 2000, 8000]) {
        const want = totalResponse({ ...m, bands: m.bands }, [f], ears[c])[0];
        expect(
          Math.abs(firMagnitudeDb(fir.channels[c], f) - want),
        ).toBeLessThan(0.05);
      }
    }
    // the left speaker is nearer: it waits 1 ms (48 samples); the right one is inverted
    const firstL = fir.channels[0].findIndex((v) => Math.abs(v) > 1e-6);
    const firstR = fir.channels[1].findIndex((v) => Math.abs(v) > 1e-6);
    expect(firstL - firstR).toBe(48);
    expect(Math.sign(fir.channels[1][firstR])).toBe(-1);
    // afir normalises to L1 = 1; the gain puts the designed level back
    const l1 = Math.max(
      ...fir.channels.map((ch) => ch.reduce((s, v) => s + Math.abs(v), 0)),
    );
    expect(fir.gainDb).toBeCloseTo(20 * Math.log10(l1), 2);
  });

  it("turns a GraphicEQ curve into a minimum-phase filter that follows it", () => {
    const m = model([], {
      graphic: [
        [31, 0],
        [63, 6],
        [125, 0],
        [1000, -4],
        [4000, 0],
        [16000, 3],
      ],
    });
    const fir = buildFir(m);
    expect(fir.channels).toHaveLength(1);
    for (const f of [63, 300, 1000, 4000, 16000]) {
      expect(
        Math.abs(firMagnitudeDb(fir.channels[0], f) - totalResponse(m, [f])[0]),
      ).toBeLessThan(0.3);
    }
    // minimum phase: the energy is at the start
    const energy = (from: number, to: number) =>
      fir.channels[0].slice(from, to).reduce((s, v) => s + v * v, 0);
    expect(energy(0, 512)).toBeGreaterThan(
      energy(512, fir.channels[0].length) * 20,
    );
  });

  it("is a float WAV MA can read", () => {
    const wav = encodeWav(buildFir(model([newBand(500, "BP")])));
    const v = new DataView(wav.buffer);
    expect(String.fromCharCode(...wav.subarray(0, 4))).toBe("RIFF");
    expect(v.getUint16(20, true)).toBe(3);
    expect(v.getUint32(24, true)).toBe(48000);
  });
});

describe("MA parametric_eq", () => {
  it("writes steep cuts and loudness as sections and reads them back as one band", () => {
    const m = model(
      [
        { ...newBand(80, "HP"), slope: 24, lr: true },
        { ...newBand(40, "HP"), slope: 48 },
        { ...newBand(3000), gain: 2, q: 1.4, channel: "L" },
      ],
      { preamp: -2, earPreamp: { R: -1 }, loudness: 4 },
    );
    const peq = toParametricEq(m);
    expect(peq.bands).toHaveLength(2 + 4 + 1 + 2);
    expect(peq.preamp).toBe(-6);
    expect(peq.per_channel_preamp).toEqual({ FR: -1 });
    expect(peq.bands.find((b) => b.channel === AudioChannel.FL)?.gain).toBe(2);
    const back = fromParametricEq(peq);
    expect(
      back.bands
        .slice(0, 3)
        .map((b) => [
          b.type,
          b.freq,
          b.slope ?? 12,
          !!b.lr,
          b.channel ?? "all",
        ]),
    ).toEqual([
      ["HP", 80, 24, true, "all"],
      ["HP", 40, 48, false, "all"],
      ["PK", 3000, 12, false, "L"],
    ]);
  });

  it("reads a speaker's existing EQ (like the dining room's) without losing anything", () => {
    const existing: ParametricEQFilter = {
      type: DSPFilterType.PARAMETRIC_EQ,
      enabled: true,
      preamp: -2,
      per_channel_preamp: {},
      bands: [
        {
          frequency: 65,
          q: 0.7,
          gain: 2,
          type: ParametricEQBandType.LOW_SHELF,
          enabled: true,
          channel: AudioChannel.ALL,
        },
        {
          frequency: 95,
          q: 1,
          gain: 1.5,
          type: ParametricEQBandType.PEAK,
          enabled: true,
          channel: AudioChannel.ALL,
        },
        {
          frequency: 8000,
          q: 0.7,
          gain: -1,
          type: ParametricEQBandType.HIGH_SHELF,
          enabled: false,
          channel: AudioChannel.ALL,
        },
      ],
    };
    const m = fromParametricEq(existing);
    expect(m.preamp).toBe(-2);
    expect(
      m.bands.map((b) => [b.type, b.freq, b.gain, b.q, b.enabled]),
    ).toEqual([
      ["LSC", 65, 2, 0.7, true],
      ["PK", 95, 1.5, 1, true],
      ["HSC", 8000, -1, 0.7, false],
    ]);
    expect(toParametricEq(m).bands).toHaveLength(2);
  });
});

describe("speaker chains", () => {
  const other = {
    type: DSPFilterType.TONE_CONTROL,
    enabled: true,
    bass_level: 1,
    mid_level: 0,
    treble_level: 0,
  } as const;
  const peq = toParametricEq(model([{ ...newBand(100), gain: 3 }]));
  const base: DSPConfig = {
    enabled: false,
    input_gain: 0,
    output_gain: 0,
    preset_id: "p1",
    filters: [
      other,
      { ...peq, bands: [] },
      {
        type: DSPFilterType.CONVOLUTION,
        enabled: true,
        ir_id: "old",
        gain: 0,
        per_channel_irs: {},
      },
    ],
  };

  it("replaces the EQ in place, keeps the other filters and turns DSP on", () => {
    const merged = mergeDsp(base, peq, {}, new Set(["old"]));
    expect(merged.enabled).toBe(true);
    expect(merged.preset_id).toBeNull();
    expect(merged.filters.map((f) => f.type)).toEqual([
      DSPFilterType.TONE_CONTROL,
      DSPFilterType.PARAMETRIC_EQ,
      DSPFilterType.SAFETY_LIMITER,
    ]);
    expect(eqStatus(merged, peq, {}, new Set(["old"]))).toBe("ok");
    expect(eqStatus(base, peq, {}, new Set(["old"]))).toBe("differs");
    expect(eqStatus({ ...base, filters: [other] }, peq, {}, new Set())).toBe(
      "missing",
    );
    expect(eqStatus({ ...merged, enabled: false }, peq, {}, new Set())).toBe(
      "dsp_off",
    );
  });

  it("puts the convolution in the EQ's place and manages effects only when asked", () => {
    const fir = model([newBand(500, "AP")], {
      effects: {
        ...DEFAULT_EFFECTS,
        manage: true,
        crossfeed: { enabled: true, strength: 0.3, soundstage: 0.5 },
        dynamics: "night",
      },
    });
    const conv = eqFilter(fir, { irId: "new", gainDb: 1.5 });
    const fx = effectFilters(fir);
    const merged = mergeDsp(base, conv, fx, new Set(["old"]));
    expect(merged.filters.map((f) => f.type)).toEqual([
      DSPFilterType.TONE_CONTROL,
      DSPFilterType.CONVOLUTION,
      DSPFilterType.CROSSFEED,
      DSPFilterType.COMPRESSOR,
      DSPFilterType.SAFETY_LIMITER,
    ]);
    expect(eqStatus(merged, conv, fx, new Set(["old", "new"]))).toBe("ok");
    const balanceOnly = model([], {
      effects: { ...DEFAULT_EFFECTS, manage: true, balance: 20 },
    });
    const withOwnLimiter = mergeDsp(
      {
        ...base,
        filters: [
          ...base.filters,
          { type: DSPFilterType.SAFETY_LIMITER, enabled: true, ceiling: -2 },
        ],
      },
      peq,
      effectFilters(balanceOnly),
      new Set(["old"]),
    );
    expect(
      withOwnLimiter.filters.some(
        (f) => f.type === DSPFilterType.SAFETY_LIMITER && f.enabled,
      ),
    ).toBe(true);
    expect(effectFilters(model([]))).toEqual({});
  });
});

describe("speakers and groups", () => {
  const player = (p: Partial<Player>): Player =>
    ({
      player_id: "x",
      name: "X",
      type: PlayerType.PLAYER,
      enabled: true,
      hide_in_ui: false,
      group_members: [],
      synced_to: null,
      supported_features: [],
      ...p,
    }) as Player;

  it("lists real speakers, and says when grouping turns the EQ off", () => {
    const list = eqCandidates([
      player({ name: "B" }),
      player({ name: "A" }),
      player({ type: PlayerType.GROUP, name: "G" }),
    ]);
    expect(list.map((p) => p.name)).toEqual(["A", "B"]);
    expect(groupNote(player({ group_members: ["x", "y"] }))).toBe(
      "leads_group",
    );
    expect(
      groupNote(
        player({
          group_members: ["x", "y"],
          supported_features: [PlayerFeature.MULTI_DEVICE_DSP],
        }),
      ),
    ).toBeNull();
    expect(groupNote(player({ synced_to: "y" }))).toBe("follows");
    expect(groupNote(player({ group_members: ["x"] }))).toBeNull();
  });
});

describe("the user's own FIR", () => {
  it("plays right after the EQ, replaces an older one, and counts in the status", async () => {
    const { userFirFilter } = await import("./maDsp");
    const peq = toParametricEq(model([newBand(100)]));
    const m = model([newBand(100)], {
      fir: { irId: "room2", name: "Rum", gain: -3 },
    });
    const fir = { filter: userFirFilter(m), ids: new Set(["room1", "room2"]) };
    const config: DSPConfig = {
      enabled: true,
      input_gain: 0,
      output_gain: 0,
      filters: [
        {
          type: DSPFilterType.CONVOLUTION,
          enabled: true,
          ir_id: "room1",
          gain: 0,
          per_channel_irs: {},
        },
        {
          type: DSPFilterType.CONVOLUTION,
          enabled: true,
          ir_id: "mine",
          gain: 0,
          per_channel_irs: {},
        },
      ],
    };
    const merged = mergeDsp(config, peq, {}, new Set(), fir);
    expect(
      merged.filters.map((f) =>
        f.type === DSPFilterType.CONVOLUTION ? f.ir_id : f.type,
      ),
    ).toEqual([
      DSPFilterType.PARAMETRIC_EQ,
      "room2",
      "mine",
      DSPFilterType.SAFETY_LIMITER,
    ]);
    expect(eqStatus(merged, peq, {}, new Set(), fir)).toBe("ok");
    expect(
      eqStatus(merged, peq, {}, new Set(), { filter: null, ids: fir.ids }),
    ).toBe("differs");
  });
});
