import { describe, expect, it } from "vitest";
import { headroomInfo } from "./chain";
import da from "./i18n/da.json";
import en from "./i18n/en.json";
import { emptyModel, newBand } from "./model";
import { BUILTIN_PRESETS, fixMove, SOUND_FIXES } from "./presets";

describe("built-in presets", () => {
  it("have a name in both languages", () => {
    for (const names of [da.equalizer.builtin, en.equalizer.builtin])
      expect(Object.keys(names).sort()).toEqual(
        Object.keys(BUILTIN_PRESETS).sort(),
      );
  });

  it("car: keeps the bass and leaves room for its loudest band", () => {
    const { preamp, bands } = BUILTIN_PRESETS.car();
    for (const b of bands.filter((x) => x.freq < 200))
      expect(b.gain).toBeGreaterThan(0);
    expect(-preamp).toBeGreaterThanOrEqual(
      Math.max(...bands.map((b) => b.gain)),
    );
  });

  it("one-tap sound fixes and narrow boosts never clip without lowering headroom", () => {
    for (const fix of SOUND_FIXES) {
      expect(headroomInfo(fixMove(emptyModel(), fix.move)).kind).toBe("ok");
    }
    const narrow = {
      ...emptyModel(),
      preamp: 0,
      bands: [{ ...newBand(63.7), gain: 6, q: 25 }],
    };
    expect(headroomInfo(narrow).kind).toBe("clips");
    expect(headroomInfo(narrow).peak).toBeGreaterThan(5.8);
  });
});
