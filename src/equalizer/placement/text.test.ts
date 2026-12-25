import { i18n, switchLocale } from "@/plugins/i18n";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { SPEAKER_TYPES } from "./catalogue";

beforeAll(async () => {
  await switchLocale("da");
  await switchLocale("en");
});
import { FURNITURE_KINDS, OPENING_KINDS, ROOM_STARTS } from "./furniture";
import da from "./i18n/da.json";
import en from "./i18n/en.json";
import { measure, startLayout, type Layout } from "./layout";
import { micPlan } from "./micPlan";
import { micText } from "./micText";
import { newPlacement, SURFACE_KINDS, withRoomStart } from "./placementData";
import { resolveSpeaker } from "./resolve";
import { adviceText, measureRows, titleText } from "./sentences";
import { isDanish, pt } from "./text";

const flat = (tree: object, path = ""): [string, string][] =>
  Object.entries(tree).flatMap(([k, v]) =>
    typeof v === "string"
      ? [[path + k, v] as [string, string]]
      : flat(v as object, `${path}${k}.`),
  );
const english = new Map(flat(en.equalizer.placement_guide));
const danish = new Map(flat(da.equalizer.placement_guide));

describe("the guide's texts", () => {
  it("are the same in both languages, placeholders included", () => {
    expect([...danish.keys()]).toEqual([...english.keys()]);
    const holes = (t?: string) => t?.match(/\{\d\}/g)?.sort();
    for (const [key, text] of english)
      expect([key, holes(danish.get(key))]).toEqual([key, holes(text)]);
  });

  it("exist for every key the code names, and for every kind there is", () => {
    const code = readdirSync(__dirname)
      .filter((f) => /\.(vue|ts)$/.test(f) && !f.endsWith(".test.ts"))
      .map((f) => readFileSync(join(__dirname, f), "utf8"))
      .join("\n");
    const named = [...code.matchAll(/\bpt\(\s*["'`]([\w.-]+)["'`]/g)].map(
      (m) => m[1],
    );
    expect(named.length).toBeGreaterThan(80);
    const kinds = [
      ...SPEAKER_TYPES.map((t) => `type.${t}`),
      ...[...FURNITURE_KINDS, ...OPENING_KINDS].map((k) => `thing.${k}`),
      ...ROOM_STARTS.map((k) => `start.${k}`),
      ...Object.entries(SURFACE_KINDS).flatMap(([name, list]) =>
        list.map((v) => `surfaces.${name}_${v}`),
      ),
    ];
    for (const key of [...named, ...kinds])
      expect([key, english.has(key)]).toEqual([key, true]);
  });
});

describe("what the guide says", () => {
  beforeAll(() => {
    i18n.global.locale.value = "da";
    return () => (i18n.global.locale.value = "en");
  });
  const vista = resolveSpeaker({ id: "martinlogan-vista" })!;
  const says = (layout: Layout) =>
    measureRows(measure(layout, vista)).map(
      (r) => `${titleText(r.measure, r.both)}: ${adviceText(r.measure)}`,
    );

  it("is a plain sentence, one for the two when they are alike", () => {
    expect(isDanish()).toBe(true);
    const layout = startLayout(vista);
    expect(says(layout)).toContain(
      "Begge højttalere til væggen bag: 36 cm længere fra væggen.",
    );
    layout.speakers[0].y += 10;
    expect(says(layout)).toContain(
      "Venstre højttaler til væggen bag: 26 cm længere fra væggen.",
    );
    layout.seat.x -= 60;
    expect(says(layout).join(" ")).toMatch(/tættere på den venstre/);
  });

  it("has a text for everything that can be measured, for every speaker", () => {
    for (const type of SPEAKER_TYPES)
      for (const asPair of [false, true])
        for (const toe of [-30, 5, 50])
          for (const size of [150, 400, 1200]) {
            const s = resolveSpeaker({ own: { name: "", type } }, asPair)!;
            const layout = startLayout(s, { width: size, length: size });
            layout.speakers.forEach((x, i) => (x.toe = toe + i * 10));
            for (const m of measure(layout, s))
              expect(`${titleText(m)} ${adviceText(m)}`).not.toMatch(
                /equalizer\./,
              );
          }
  });

  it("tells where to measure without the drawing", () => {
    const p = withRoomStart(
      newPlacement({ id: "martinlogan-vista" }),
      "living",
    );
    const { points, count, recommended } = micPlan(p);
    expect(count).toBe(recommended.count);
    expect(points).toHaveLength(count);
    expect(micText(points[0], p)).toBe(
      "Sofa, midterste plads, i ørehøjde: ca. 105 cm over gulvet",
    );
    const moved = micPlan({ ...p, mics: { 0: { x: 1, y: 2 } } }).points[0];
    expect(micText(moved, p)).toMatch(/^100 cm fra venstre væg, 200 cm/);
    for (const everywhere of [false, true])
      for (const point of micPlan({ ...p, everywhere }, 12).points)
        expect(micText(point, p)).not.toMatch(/equalizer\.|undefined/);
    expect(pt("link")).toBe("Placering af højttalere");
  });
});
