import { describe, expect, it } from "vitest";
import { allAdvice } from "./advice";
import { roomSound } from "./combine";
import type { Hardness } from "./surfaces";
import da from "./i18n/da.json";
import en from "./i18n/en.json";
import { recommendCount } from "./micCount";
import { generalMicSteps, suggestMicPositions } from "./micPositions";
import { randomPlan } from "./testRooms";
import type { ListeningUse } from "./types";

const PLANS = Array.from({ length: 300 }, (_, i) => randomPlan(i + 9000));
const USES: ListeningUse[] = ["chair", "sofa", "several", "everywhere"];
const flat = (tree: object, path = ""): [string, string][] =>
  Object.entries(tree).flatMap(([k, v]) =>
    typeof v === "string" ? [[path + k, v]] : flat(v, `${path}${k}.`),
  ) as [string, string][];
const english = new Map(flat(en));
const danish = new Map(flat(da));
const holes = (t = "") => t.match(/\{\d\}/g)?.sort() ?? [];

describe("the texts", { timeout: 60_000 }, () => {
  it("are the same in both languages, placeholders included", () => {
    expect([...danish.keys()].sort()).toEqual([...english.keys()].sort());
    for (const [k, v] of english)
      expect(holes(danish.get(k))).toEqual(holes(v));
  });

  it("exist for everything that can be said, and none is left over", () => {
    /** key to its number of values */
    const used = new Map<string, number>();
    const use = (key: string, args: unknown[] = []) =>
      used.set(key, args.length);
    for (const p of PLANS) {
      for (const how of USES)
        for (const m of suggestMicPositions({ ...p, use: how, count: 12 })) {
          use(m.textKey, m.textArgs);
          use(m.reasonKey);
        }
      for (const a of allAdvice(p)) {
        use(`${a.textKey}.title`);
        use(`${a.textKey}.text`);
      }
    }
    const { room } = PLANS[0];
    for (const how of USES) {
      for (const s of generalMicSteps({ use: how, count: 12 })) {
        use(s.textKey, s.textArgs);
        use(s.reasonKey);
      }
      for (const seats of [1, 9])
        for (const size of [0, 4, 6.5, 9])
          use(
            recommendCount({
              use: how,
              seats,
              room: size
                ? {
                    ...room,
                    cutOut: undefined,
                    openings: [],
                    width: size,
                    depth: size,
                  }
                : undefined,
            }).reasonKey,
          );
    }
    for (const hardness of [
      "hard",
      "mixed",
      "soft",
      null,
    ] as (Hardness | null)[]) {
      use(`equalizer.roomplan.surfaces.${hardness ?? "unknown"}`);
      for (const seconds of [undefined, null, 0.15, 0.45, 1.5])
        for (const m of roomSound({
          decay: seconds === undefined ? null : { seconds, doubleSlope: true },
          surfaces: { hardness, sure: false, unknown: [], textKey: "" },
        }).messages)
          use(m.textKey, m.textArgs);
    }
    use("equalizer.roomplan.advice.measure_again");
    expect([...used.keys()].sort()).toEqual([...english.keys()].sort());
    for (const [key, count] of used)
      expect(holes(english.get(key)), key).toHaveLength(count);
  });
});
