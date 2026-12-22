import { describe, expect, it } from "vitest";
import da from "./i18n/da.json";
import en from "./i18n/en.json";
import { BUILTIN_PRESETS } from "./presets";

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
});
