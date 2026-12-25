// What a taste does to the sound: level, headroom, and that it comes off again without a trace.
// Claude AI, 2026-12-20.
import {
  DSPFilterType,
  type DSPConfig,
  type DSPIRMetadata,
  type ParametricEQFilter,
} from "@/plugins/api/interfaces";
import { $t, i18n } from "@/plugins/i18n";
import { describe, expect, it } from "vitest";
import { totalResponse } from "../biquad";
import { chainPeak } from "../chain";
import { LEVEL_FREQS, loudnessChange } from "../levelMatch";
import { fromParametricEq, irName, toParametricEq } from "../maDsp";
import { applyEqualizerMessages } from "../messages";
import { emptyModel, newBand, type EqModel, type EqTaste } from "../model";
import { sanitizeModel } from "../presets";
import { activeEq, versionModel } from "../rooms/activeVersion";
import { composeDsp, NO_CHAIN } from "../rooms/chain";
import { addVersion, emptyRoom, packRooms, readRooms } from "../rooms/roomData";
import { withTone } from "../tone";
import { cleanTaste, tasteWords } from "./curve";
import { withoutTaste, withTaste } from "./layer";
import { eqUnder, sayTaste } from "./onRoom";
import { matchLevels, variantDsp } from "./variants";

const LIKED: EqTaste = { bass: 4, treble: -2, warmth: 1 };
const eq: EqModel = {
  ...emptyModel(),
  preamp: -4,
  bands: [
    { ...newBand(60), gain: -6, q: 3 },
    { ...newBand(2000), gain: 3 },
  ],
};
const config = (more: Partial<DSPConfig> = {}): DSPConfig => ({
  enabled: true,
  input_gain: 0,
  output_gain: -1,
  filters: [
    toParametricEq(eq),
    { type: DSPFilterType.SAFETY_LIMITER, enabled: true, ceiling: -1 },
  ],
  ...more,
});
const added = (dsp: DSPConfig, at: number) => {
  const f = dsp.filters[at] as ParametricEQFilter;
  return totalResponse(fromParametricEq(f), LEVEL_FREQS, "L");
};

describe("the sounds of the test", () => {
  it.each([undefined, 70])("are equally loud and never lift (%s)", (limit) => {
    const own = config();
    const levels = matchLevels(own, limit);
    const base = added(own, 0);
    const loud = (taste: EqTaste) => {
      const tone = added(variantDsp(own, taste, levels, limit), 1);
      expect(Math.max(...tone)).toBeLessThanOrEqual(0);
      return (
        loudnessChange([base.map((v, i) => v + tone[i])]) -
        loudnessChange([base])
      );
    };
    for (const taste of [
      { bass: 0, treble: 0, warmth: 0 },
      { bass: 5, treble: 0, warmth: 0 },
      { bass: -5, treble: 5, warmth: 0 },
      { bass: 3, treble: -3, warmth: 2.5 },
      { bass: 0, treble: 0, warmth: -2 },
    ])
      expect(Math.abs(loud(taste) + levels.down)).toBeLessThan(0.15);
    expect(levels.down).toBeLessThan(8);
  });

  it("keep the speaker's own filters, the limiter last", () => {
    const own = config();
    const levels = matchLevels(own);
    const next = variantDsp(own, LIKED, levels);
    expect(next.filters).toHaveLength(3);
    expect([next.filters[0], next.filters[2]]).toEqual(own.filters);
    expect(next.output_gain).toBe(-1);
  });

  it("do not wake filters of a speaker whose DSP is off", () => {
    const own = config({ enabled: false, input_gain: 3 });
    const next = variantDsp(own, LIKED, matchLevels(own));
    expect(next.enabled).toBe(true);
    expect([next.input_gain, next.output_gain]).toEqual([0, 0]);
    expect(
      next.filters.filter(
        (f) => f.enabled && f.type !== DSPFilterType.SAFETY_LIMITER,
      ),
    ).toHaveLength(1);
    expect(
      next.filters.some(
        (f) => f.type === DSPFilterType.SAFETY_LIMITER && f.enabled,
      ),
    ).toBe(true);
  });

  it("are the same whether or not an earlier taste is on", () => {
    const worn = withTaste(eq, LIKED, 60);
    const room = eq.preamp - worn.preamp;
    const has = config({ filters: [toParametricEq(worn)] });
    const plain = config({ filters: [toParametricEq(eq)] });
    const taste = { bass: -3, treble: 3, warmth: 1 };
    const on = { taste: worn.taste!, room };
    const a = variantDsp(has, taste, matchLevels(has, 60, on), 60, on);
    const b = variantDsp(plain, taste, matchLevels(plain, 60), 60);
    const sum = (dsp: DSPConfig) =>
      added(dsp, 0).map((v, i) => v + added(dsp, 1)[i]);
    const other = sum(b);
    for (const [i, v] of sum(a).entries())
      expect(Math.abs(v - other[i])).toBeLessThan(0.15);
  });

  it("ask for no bass where the speaker has none", () => {
    const deep = LEVEL_FREQS.findIndex((f) => f >= 30);
    const at = (limit?: number) =>
      totalResponse(
        fromParametricEq(
          toParametricEq(withTaste(emptyModel(), { ...LIKED }, limit)),
        ),
        LEVEL_FREQS,
        "L",
      )[deep];
    expect(at(80)).toBeLessThan(at() - 2);
  });
});

describe("a taste on a version", () => {
  it("comes off without a trace, with and without bass and treble", () => {
    for (const model of [eq, withTone(eq, { bass: 3, treble: 1 })]) {
      const on = withTaste(model, LIKED);
      expect(on.taste).toEqual(LIKED);
      expect(chainPeak(on)).toBeLessThanOrEqual(
        Math.max(0, chainPeak(model)) + 0.1,
      );
      expect(withoutTaste(on)).toEqual(model);
      expect(withTaste(on, null)).toEqual(model);
    }
  });

  it("is stored, read back, and recognised on the speaker", () => {
    const { room, version } = addVersion(emptyRoom(), {
      date: "2026-01-01",
      model: eq,
      chain: NO_CHAIN,
      taste: LIKED,
      limit: 55,
    });
    const read = readRooms(
      JSON.parse(
        JSON.stringify(packRooms({ rooms: { a: room }, mics: {} })),
      ) as unknown,
    ).rooms.a;
    expect(read.versions[0].taste).toEqual(LIKED);
    const plays = composeDsp(
      config({ filters: [] }),
      toParametricEq(versionModel(read.versions[0])),
      NO_CHAIN,
      new Set(),
    );
    expect(activeEq(plays, read, [])).toEqual({
      kind: "version",
      id: version.id,
      off: false,
    });
    // without it the speaker plays something else, and that is not claimed as the version
    const plain = { ...read.versions[0], taste: undefined };
    expect(activeEq(plays, { ...read, versions: [plain] }, []).kind).toBe(
      "changed",
    );
  });

  it("survives a preset file, and nonsense does not", () => {
    expect(sanitizeModel(withTaste(eq, LIKED)).taste).toEqual(LIKED);
    expect(cleanTaste({ bass: 99, treble: "x" })).toEqual({
      bass: 6,
      treble: 0,
      warmth: 0,
    });
    expect(cleanTaste({ bass: 0 })).toBeUndefined();
    expect(cleanTaste(null)).toBeUndefined();
  });

  it("is said in words, the strongest first", () => {
    expect(tasteWords({ bass: 1.5, treble: -4, warmth: -1.5 })).toEqual([
      { word: "treble_less", amount: "more" },
      { word: "clearer", amount: "little" },
      { word: "bass_more", amount: "touch" },
    ]);
  });

  it("goes on the speaker's own EQ, and never on one that would be lost", () => {
    const irs = [
      { ir_id: "x", name: irName("Room", "0123abcd") } as DSPIRMetadata,
    ];
    const dsp = config();
    expect(eqUnder({ config: dsp, irs }, false)?.bands).toHaveLength(2);
    expect(eqUnder({ config: dsp, irs }, "a")?.room).toBe("a");
    expect(
      eqUnder({ config: config({ enabled: false }), irs }, false)?.bands,
    ).toEqual([]);
    const played = config({
      filters: [
        {
          type: DSPFilterType.CONVOLUTION,
          enabled: true,
          ir_id: "x",
          gain: 0,
          per_channel_irs: {},
        },
      ],
    });
    expect(eqUnder({ config: played, irs }, false)).toBeNull();
  });

  it("makes a sentence of it", () => {
    const say = (key: string, args: string[] = []) =>
      $t(key, args, { locale: "en" });
    applyEqualizerMessages(i18n.global);
    expect(sayTaste({ bass: 2.5, treble: -1.5, warmth: 0 }, say)).toBe(
      "a little more bass and a touch less treble",
    );
  });
});
