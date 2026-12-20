import { describe, expect, it } from "vitest";
import { bestPlacement } from "./best";
import { SPEAKER_TYPES } from "./catalogue";
import {
  angleTo,
  judge,
  keepInside,
  measure,
  mirrored,
  startLayout,
  type Layout,
  type MeasureKey,
} from "./layout";
import { adviceFor, resolveSpeaker, seatAdvice, toeAdvice } from "./resolve";

const vista = resolveSpeaker({ id: "martinlogan-vista" })!;
const nest = resolveSpeaker({ id: "google-nest-audio" })!;
const at = (rear: number, side: number, toe = 0): Layout => ({
  room: { width: 500, length: 600 },
  speakers: [
    { x: side + vista.width / 2, y: rear + vista.depth / 2, toe },
    { x: 500 - side - vista.width / 2, y: rear + vista.depth / 2, toe },
  ],
  seat: { x: 250, y: 450 },
});
const get = (layout: Layout, key: MeasureKey, s = vista) =>
  measure(layout, s).find((m) => m.key === key)!;

describe("a value against the advice", () => {
  const range = { min: 60, ideal: 75, max: 90 };
  it("is inside, nearly or not, with how much it takes", () => {
    expect(judge(60, range)).toEqual({ status: "ok", change: 0 });
    expect(judge(90, range)).toEqual({ status: "ok", change: 0 });
    expect(judge(50, range)).toEqual({ status: "near", change: 10 });
    expect(judge(20, range)).toEqual({ status: "off", change: 40 });
    expect(judge(100, range)).toEqual({ status: "near", change: -10 });
    expect(judge(200, range)).toEqual({ status: "off", change: -110 });
    expect(judge(900, { min: 60, ideal: null, max: null }).status).toBe("ok");
    expect(judge(5, null).status).toBe("free");
  });
});

describe("measuring a room", () => {
  it("measures from the speaker's back and sides to the walls", () => {
    const layout = at(40, 70);
    expect(get(layout, "rear")).toMatchObject({
      value: 40,
      change: 21,
      status: "off",
      from: "maker",
    });
    expect(get(layout, "side")).toMatchObject({ value: 70, status: "ok" });
    expect(get(layout, "between").value).toBe(500 - 140 - vista.width);
    expect(get(layout, "balance").value).toBe(0);
    expect(get(layout, "level")).toBeUndefined();
  });

  it("tells when the two do not stand alike, or you sit to one side", () => {
    const layout = at(70, 70);
    layout.speakers[1].y += 20;
    layout.seat.x = 200;
    expect(get(layout, "level").value).toBe(20);
    expect(get(layout, "balance")).toMatchObject({ side: "left" });
    expect(get(layout, "balance").status).not.toBe("ok");
  });

  it("gives one speaker the nearest wall, a height and no stereo", () => {
    const layout = startLayout(nest);
    const keys = measure(layout, nest).map((m) => m.key);
    expect(keys).toEqual(["rear", "side", "height"]);
    expect(get(layout, "side", nest).side).toBe("left");
  });

  it("mirrors, and keeps everything inside the walls", () => {
    const moved = mirrored(at(70, 100), 1);
    expect(moved.speakers[0].x).toBe(500 - moved.speakers[1].x);
    const wild = keepInside(
      {
        ...moved,
        speakers: [
          { x: 900, y: -50, toe: 200 },
          { x: -20, y: 9000, toe: 0 },
        ],
        seat: { x: -1, y: 1e4 },
      },
      vista,
    );
    const [a, b] = wild.speakers;
    expect(b.x - a.x).toBeGreaterThanOrEqual(vista.width - 1);
    expect(a.y).toBeGreaterThan(0);
    expect(b.x).toBeLessThan(500);
    expect(wild.seat).toEqual({ x: 30, y: 570 });
  });
});

describe("which advice counts", () => {
  it("is the maker's, or the type's when the maker gives none", () => {
    expect(adviceFor(vista, "rearWallCm")).toMatchObject({
      from: "maker",
      noMakerNumber: false,
    });
    expect(adviceFor(vista, "betweenSpeakersCm")).toMatchObject({
      from: "general",
      noMakerNumber: true,
    });
    expect(adviceFor(nest, "rearWallCm").noMakerNumber).toBe(true);
    const own = resolveSpeaker({ own: { name: "DIY", type: "open-baffle" } })!;
    expect(adviceFor(own, "rearWallCm")).toMatchObject({
      range: { min: 100 },
      from: "general",
      noMakerNumber: false,
    });
    expect(adviceFor(own, "sideWallCm").range).toBeNull();
  });

  it("puts the seat farther away than the speakers are from each other", () => {
    expect(seatAdvice(vista, 200).range!.min).toBeGreaterThan(200);
    const pair = resolveSpeaker({ id: "sonos-play5-gen1" }, true)!;
    expect(seatAdvice(pair, 100).range).toMatchObject({ min: 240, max: 370 });
  });

  it("lands the torch light in the inner third of the curved panel", () => {
    expect(toeAdvice(vista, 28)).toEqual({ min: 13, ideal: 18, max: 23 });
    expect(toeAdvice(nest, 28)).toBeNull();
  });
});

describe("the best placement", () => {
  it("follows the advice in a room with space for it", () => {
    const best = bestPlacement(startLayout(vista), vista);
    expect(best.compromises).toEqual([]);
    expect(get(best.layout, "rear").value).toBe(76);
    expect(get(best.layout, "toe").status).toBe("ok");
    expect(angleTo(best.layout, 0, best.layout.seat)).toBeGreaterThan(10);
  });

  it("says what a small room has no space for", () => {
    const small = startLayout(vista, { width: 220, length: 260 });
    const { layout, compromises } = bestPlacement(small, vista);
    expect(compromises.length).toBeGreaterThan(0);
    for (const s of layout.speakers) {
      expect(s.x).toBeGreaterThan(0);
      expect(s.x).toBeLessThan(220);
    }
  });

  it("leaves the seat alone when it is asked to", () => {
    const start = startLayout(vista);
    start.seat = { x: 190, y: 400 };
    const { layout } = bestPlacement(start, vista, false);
    expect(layout.seat).toEqual(start.seat);
    expect(get(layout, "balance").status).toBe("ok");
  });

  it("works for every type, one or two, in any room", () => {
    for (const type of SPEAKER_TYPES)
      for (const asPair of [false, true])
        for (const size of [150, 300, 700, 1500]) {
          const s = resolveSpeaker({ own: { name: "", type } }, asPair)!;
          const start = startLayout(s, { width: size, length: size });
          const { layout, compromises } = bestPlacement(start, s);
          expect(layout.speakers).toHaveLength(s.pair ? 2 : 1);
          expect(
            [...layout.speakers, layout.seat].every(
              (p) => p.x >= 0 && p.y >= 0 && p.x <= size && p.y <= size,
            ),
          ).toBe(true);
          if (size === 700) expect([type, compromises]).toEqual([type, []]);
        }
  });

  it("is quick enough to run on a phone", () => {
    const start = performance.now();
    bestPlacement(startLayout(vista, { width: 1500, length: 1500 }), vista);
    expect(performance.now() - start).toBeLessThan(1000);
  });
});
