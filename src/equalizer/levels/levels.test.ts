// The arithmetic of "equally loud": the weighting, the plan, and the adjustment in a
// speaker's DSP next to its EQ. Claude AI, 2026-12-20.
import { DSPFilterType, type DSPConfig } from "@/plugins/api/interfaces";
import { describe, expect, it } from "vitest";
import { player } from "../../../tests/fixtures/player";
import { toParametricEq } from "../maDsp";
import { RESPONSE_FREQS } from "../measure/analysis";
import { emptyModel, newBand } from "../model";
import { composeDsp, NO_CHAIN, soundsSame } from "../rooms/chain";
import { blocked, groupSkipsDsp } from "./blocked";
import { trailingGainFilter } from "../limiter";
import { keepLevel, levelState, ownGain, withLevel } from "./gain";
import {
  addCheck,
  differences,
  emptyLevels,
  micProcessing,
  packLevels,
  readLevels,
  type Conditions,
  type LevelCheck,
} from "./levelData";
import { dspLevel, loudness } from "./loudness";
import { loudnessNow, MAX_CUT_DB, planLevels } from "./plan";
import { volumeBy } from "./volumeHold";

const flat = RESPONSE_FREQS.map(() => -30);
const eq = (gain: number, preamp: number) =>
  toParametricEq({
    ...emptyModel(),
    preamp,
    bands: [{ ...newBand(1000), gain }],
  });
const dsp = (over: Partial<DSPConfig> = {}): DSPConfig => ({
  enabled: true,
  input_gain: 0,
  output_gain: 0,
  filters: [],
  ...over,
});
const under: Conditions = {
  deviceId: "d1",
  device: "Phone",
  mic: "Microphone",
  processing: "raw",
  volume: 30,
};
const check = (over: Partial<LevelCheck> = {}): LevelCheck => ({
  date: "2026-01-01T12:00:00Z",
  under,
  db: flat,
  unknown: "",
  spread: 0,
  ...over,
});

describe("loudness", () => {
  it("follows the volume exactly", () => {
    expect(loudness(flat.map((v) => v + 4)) - loudness(flat)).toBeCloseTo(4, 6);
  });
  it("judges a small speaker without deep bass like a large one", () => {
    const small = flat.map((v, i) => (RESPONSE_FREQS[i] < 150 ? v - 40 : v));
    const boomy = flat.map((v, i) => (RESPONSE_FREQS[i] < 150 ? v + 10 : v));
    expect(loudness(small)).toBeCloseTo(loudness(flat), 6);
    expect(loudness(boomy)).toBeCloseTo(loudness(flat), 6);
  });
  it("lets a narrow resonance count for little", () => {
    const peak = flat.map((v, i) =>
      Math.abs(Math.log2(RESPONSE_FREQS[i] / 400)) < 0.1 ? v + 12 : v,
    );
    expect(loudness(peak) - loudness(flat)).toBeGreaterThan(0.2);
    expect(loudness(peak) - loudness(flat)).toBeLessThan(1.2);
  });
});

describe("what the DSP adds", () => {
  it("counts every gain in the chain", () => {
    const level = dspLevel(
      dsp({
        input_gain: -1,
        output_gain: -2,
        filters: [
          eq(0, -3),
          { type: DSPFilterType.GAIN, enabled: true, gain: -4 },
          { type: DSPFilterType.GAIN, enabled: false, gain: -20 },
        ],
      }),
    );
    expect(level.db[100]).toBeCloseTo(-10, 6);
    expect(level.unknown).toBe("");
  });
  it("is nothing when it is off", () => {
    const off = dspLevel(dsp({ enabled: false, output_gain: -9 }));
    expect(Math.max(...off.db.map(Math.abs))).toBe(0);
  });
  it("marks filters it does not know, but not a limiter", () => {
    const limiter = {
      type: DSPFilterType.SAFETY_LIMITER,
      enabled: true,
      ceiling: -1,
    } as const;
    const fir = {
      type: DSPFilterType.CONVOLUTION,
      enabled: true,
      ir_id: "x",
      gain: 0,
      per_channel_irs: {},
    } as const;
    expect(dspLevel(dsp({ filters: [limiter] })).unknown).toBe("");
    const unknown = dspLevel(dsp({ filters: [limiter, fir] })).unknown;
    expect(unknown).not.toBe("");
    const c = check({ unknown });
    expect(loudnessNow(c, dsp({ filters: [fir] }), 0)).not.toBeNull();
    expect(loudnessNow(c, dsp(), 0)).toBeNull();
  });
  it("gives another loudness for another EQ without a new check", () => {
    const before = loudnessNow(check(), dsp(), 0)!;
    const after = loudnessNow(check(), dsp({ filters: [eq(0, -6)] }), 0)!;
    expect(after - before).toBeCloseTo(-6, 6);
  });
  it("leaves the adjustment itself out", () => {
    expect(loudnessNow(check(), dsp({ output_gain: -5 }), 0)).toBeCloseTo(
      loudness(flat),
      6,
    );
  });
});

describe("the plan", () => {
  it("turns the louder ones down to the quietest, and none up", () => {
    const plan = planLevels({ a: -30, b: -26.1, c: -28 })!;
    expect(plan.rooms.a.db).toBe(0);
    expect(plan.rooms.b.db).toBe(-4);
    expect(plan.rooms.c.db).toBe(-2);
    expect(plan.rooms.b.above).toBeCloseTo(3.9);
    expect(plan.weak).toEqual([]);
    expect(plan.biggest).toBe(4);
  });
  it("needs two rooms", () => expect(planLevels({ a: -30 })).toBeNull());
  it("does not turn everything down for one weak speaker", () => {
    const plan = planLevels({ a: -50, b: -30, c: -32 })!;
    expect(plan.rooms.b.db).toBe(-MAX_CUT_DB);
    expect(plan.rooms.a.db).toBe(0);
    expect(plan.rooms.a.behind).toBe(12);
    expect(plan.weak).toEqual(["a"]);
    expect(plan.withoutWeak).toBe(2);
  });
  it("never leaves the allowed range", () => {
    for (let i = 0; i < 200; i++) {
      const loud = Object.fromEntries(
        Array.from({ length: 5 }, (_, n) => [n, -60 + Math.random() * 40]),
      );
      for (const r of Object.values(planLevels(loud)!.rooms)) {
        expect(r.db).toBeLessThanOrEqual(0);
        expect(r.db).toBeGreaterThanOrEqual(-MAX_CUT_DB);
      }
    }
  });
});

describe("the adjustment on a speaker", () => {
  const cutOf = (c: DSPConfig) => trailingGainFilter(c.filters)?.gain ?? 0;
  it("writes a trailing Gain filter ahead of Safety Limiter and never touches output_gain", () => {
    const start = dsp({ output_gain: -1.5, filters: [eq(5, -5.5)] });
    const { config, applied } = withLevel(start, -4);
    expect(config.output_gain).toBe(-1.5);
    expect(cutOf(config)).toBe(-4);
    expect(config.filters.at(-1)?.type).toBe(DSPFilterType.SAFETY_LIMITER);
    expect(levelState(config, applied)).toBe("on");
    expect(ownGain(config, applied)).toBe(-1.5);
    const again = withLevel(config, -2, applied);
    expect(again.config.output_gain).toBe(-1.5);
    expect(cutOf(again.config)).toBe(-2);
    const off = withLevel(again.config, 0, again.applied);
    expect(off.config.output_gain).toBe(-1.5);
    expect(off.config.filters).toEqual(start.filters);
    expect(levelState(off.config, off.applied)).toBe("none");
  });
  it("never turns up", () => {
    expect(cutOf(withLevel(dsp(), 3).config)).toBe(0);
  });
  it("survives another version of the EQ", () => {
    const { config, applied } = withLevel(dsp({ filters: [eq(3, -3.5)] }), -4);
    const other = composeDsp(config, eq(6, -6.5), NO_CHAIN, new Set());
    expect(levelState(other, applied)).toBe("on");
    expect(cutOf(other)).toBe(-4);
  });
  it("turns a DSP on that was off without anything else being heard, and back", () => {
    const start = dsp({ enabled: false, filters: [eq(6, 0)] });
    const { config, applied } = withLevel(start, -3);
    expect(config.enabled).toBe(true);
    expect(soundsSame(config, start)).toBe(true);
    expect(
      config.filters.some(
        (f) => f.type === DSPFilterType.SAFETY_LIMITER && f.enabled,
      ),
    ).toBe(true);
    // a second adjustment does not forget it
    const second = withLevel(config, -2, applied);
    const back = withLevel(second.config, 0, second.applied);
    expect(back.config).toEqual({ ...start, preset_id: null });
  });
  it("sees that the gain filter was changed by hand, and takes it as the speaker's own", () => {
    const { config, applied } = withLevel(dsp(), -4);
    const byHand: DSPConfig = {
      ...config,
      filters: config.filters.map((f) =>
        f.type === DSPFilterType.GAIN ? { ...f, gain: -1 } : f,
      ),
    };
    expect(levelState(byHand, applied)).toBe("changed");
    const next = withLevel(byHand, -2, applied);
    expect(
      next.config.filters
        .filter((f) => f.type === DSPFilterType.GAIN)
        .map((f) => (f as { gain: number }).gain),
    ).toEqual([-1, -2]);
  });
  it("recognises an older output_gain adjustment that the server migrated to a Gain filter", () => {
    const legacyApplied = { db: -4, own: -1.5, date: "2026-12-20T00:00:00Z" };
    const migrated = dsp({
      output_gain: 0,
      filters: [
        { type: DSPFilterType.GAIN, enabled: true, gain: 0 },
        eq(5, -5.5),
        { type: DSPFilterType.GAIN, enabled: true, gain: -5.5 },
        { type: DSPFilterType.SAFETY_LIMITER, enabled: true, ceiling: -2 },
      ],
    });
    expect(levelState(migrated, legacyApplied)).toBe("on");
    const cleared = withLevel(migrated, 0, legacyApplied);
    expect(cutOf(cleared.config)).toBe(-1.5);
  });
  it("is still known when the gain cannot go that low", () => {
    const { config, applied } = withLevel(dsp({ output_gain: -5 }), -65);
    expect(cutOf(config)).toBe(-60);
    expect(levelState(config, applied)).toBe("on");
    expect(cutOf(withLevel(config, 0, applied).config)).toBe(0);
  });
  it("stays on when the sound from before the first measurement is put back", () => {
    const before = dsp({ enabled: false });
    const { config, applied } = withLevel(dsp({ filters: [eq(3, -3)] }), -4);
    const { config: put } = keepLevel(before, config, applied);
    expect(cutOf(put)).toBe(-4);
    expect(put.enabled).toBe(true);
    expect(soundsSame(put, before)).toBe(true);
    // and one taken off does not come back with a DSP that was kept while it was on
    const taken = withLevel(config, 0, applied);
    const again = keepLevel(config, taken.config, taken.applied);
    expect(cutOf(again.config)).toBe(0);
    expect(keepLevel(before, config).config).toBe(before);
  });
});

describe("the round", () => {
  it("only compares the same device, microphone, settings and volume", () => {
    expect(differences(under, { ...under })).toEqual([]);
    expect(differences(under, { ...under, volume: 40 })).toEqual(["volume"]);
    expect(differences(under, { ...under, mic: "USB" })).toEqual(["mic"]);
    expect(differences(under, { ...under, processing: "unknown" })).toEqual([
      "processing",
    ]);
    expect(
      differences(under, { ...under, deviceId: "d2", mic: "Other" }),
    ).toEqual(["device"]);
  });
  it("starts afresh under other conditions", () => {
    let s = addCheck(emptyLevels(), "a", check());
    s = addCheck(s, "b", check());
    expect(Object.keys(s.checks)).toEqual(["a", "b"]);
    s = addCheck(s, "c", check({ under: { ...under, volume: 40 } }));
    expect(Object.keys(s.checks)).toEqual(["c"]);
    expect(s.round?.volume).toBe(40);
  });
  it("is kept as it was", () => {
    let s = addCheck(emptyLevels(), "a", check({ repeat: 0.5, spread: 1 }));
    s = {
      ...s,
      applied: {
        a: {
          db: -3,
          own: 0,
          date: "",
          wasOff: { on: [0], input: 2, output: -1 },
        },
      },
    };
    const read = readLevels(JSON.parse(JSON.stringify(packLevels(s))));
    expect(read).toEqual(s);
    expect(readLevels({ checks: { a: { db: "x" } }, applied: 3 })).toEqual(
      emptyLevels(),
    );
  });
  it("knows a microphone the browser adjusts", () => {
    const raw = {
      autoGainControl: false,
      noiseSuppression: false,
      echoCancellation: false,
    };
    expect(micProcessing(raw)).toBe("raw");
    expect(micProcessing({ ...raw, autoGainControl: true })).toBe("processed");
    expect(micProcessing({ echoCancellation: false })).toBe("unknown");
  });
});

describe("a speaker", () => {
  it("is not checked when it cannot be compared", () => {
    const p = player({ volume_level: 20, volume_control: "native" });
    expect(blocked(p)).toBeNull();
    expect(blocked({ ...p, available: false })).toBe("offline");
    expect(blocked({ ...p, volume_control: "none" })).toBe("no_volume");
    expect(blocked({ ...p, synced_to: "x" })).toBe("grouped");
    expect(blocked({ ...p, group_members: [p.player_id, "x"] })).toBe(
      "grouped",
    );
    expect(blocked({ ...p, volume_muted: true })).toBe("muted");
  });
  it("can have its volume set by another device", () => {
    const p = player({ volume_level: 20, volume_control: "native" });
    expect(volumeBy(p)).toBe("speaker");
    expect(volumeBy({ ...p, volume_control: "media_player.amp" })).toBe(
      "other",
    );
  });
  it("says when its group goes past the DSP", () => {
    const lead = player({ player_id: "l", group_members: ["l", "m"] });
    const member = player({ player_id: "m", synced_to: "l" });
    const all = { l: { ...lead, supported_features: [] }, m: member };
    expect(groupSkipsDsp(member, all)).toBe(true);
    expect(groupSkipsDsp(player({ player_id: "s" }), all)).toBe(false);
  });
});
