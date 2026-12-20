import { describe, expect, it } from "vitest";
import { RESPONSE_FREQS } from "../measure/analysis";
import { emptyModel } from "../model";
import { NO_CHAIN } from "../rooms/chain";
import { addMeasurement, addVersion, emptyRoom } from "../rooms/roomData";
import { measureAt, randomFrom } from "./room.fixture";
import { bassFigures, bassRange } from "./score";
import { suggest, type PlacementFacts } from "./suggest";
import {
  addTry,
  MAX_TRIES,
  noMoves,
  packMoves,
  readMoves,
  removeTry,
  setApartOlder,
  type Moves,
} from "./tries";
import { compareTries, marginFor } from "./verdict";

const measurement = (id: string, db: number[], device = "Phone") => ({
  id,
  date: "2026-01-01",
  positions: 3,
  db,
  device,
  calibrated: false,
});
/** An even curve with bumps: [Hz, dB, octaves wide]. */
const curve = (...bumps: [number, number, number?][]) =>
  RESPONSE_FREQS.map((f) =>
    bumps.reduce(
      (s, [at, db, wide = 0.15]) =>
        s + db * Math.exp(-((Math.log2(f / at) / wide) ** 2)),
      4 / (1 + (f / 150) ** 2),
    ),
  );
const start = (db: number[]) => addTry(noMoves(), measurement("a", db), "");
const advice = (moves: Moves, facts?: PlacementFacts) =>
  suggest(
    compareTries(moves.tries),
    moves.tries,
    facts,
    moves.tries.filter((t) => t.place === moves.now).at(-1),
  );

describe("the bass of one place", () => {
  it("finds the peak, the dip and the level", () => {
    const f = bassFigures(curve([45, 8], [95, -12]), [30, 300]);
    expect(f.peak.freq).toBeGreaterThan(42);
    expect(f.peak.freq).toBeLessThan(48);
    expect(f.dip.freq).toBeGreaterThan(90);
    expect(f.dip.freq).toBeLessThan(100);
    expect(f.dip.db).toBeLessThan(-8);
    const strong = bassFigures(
      curve().map((v, i) => (RESPONSE_FREQS[i] < 300 ? v + 6 : v)),
      [30, 300],
    );
    expect(strong.level - bassFigures(curve(), [30, 300]).level).toBeCloseTo(
      6,
      0,
    );
  });

  it("counts a dip for more than a peak of the same size, and missing bass too", () => {
    const score = (db: number[]) => bassFigures(db, [30, 300]).score;
    expect(score(curve([80, -9]))).toBeGreaterThan(score(curve([80, 9])) + 0.5);
    expect(
      score(curve().map((v, i) => (RESPONSE_FREQS[i] < 400 ? v - 8 : v))),
    ).toBeGreaterThan(score(curve()) + 2);
  });

  it("judges all of them over the range the deepest one plays", () => {
    const thin = curve().map((v, i) => (RESPONSE_FREQS[i] < 80 ? v - 20 : v));
    const [from] = bassRange([{ db: thin }, { db: curve() }]);
    expect(from).toBe(30);
    expect(bassRange([{ db: thin }])[0]).toBeGreaterThan(60);
    // a hole is not the end of the bass
    expect(bassRange([{ db: curve([80, -15]) }])[0]).toBe(30);
    expect(bassRange([{ db: curve(), trusted: [60, 9000] }])[0]).toBe(60);
  });
});

describe("the verdict", () => {
  it("has nothing to compare with one try", () => {
    expect(compareTries([])).toBeNull();
    expect(compareTries(start(curve()).tries)!.verdict).toBe("one");
  });

  it("names the best and why, its drawbacks too", () => {
    let moves = start(curve([90, -14]));
    moves = addTry(moves, measurement("b", curve([90, -4], [45, 8])), "x");
    const c = compareTries(moves.tries)!;
    expect(c.verdict).toBe("better");
    expect(c.best.id).toBe("b");
    expect(c.against!.id).toBe("a");
    expect(c.reasons[0]).toMatchObject({ kind: "dip" });
    expect(c.reasons[0].freq).toBeCloseTo(90, -1);
    expect(c.reasons.map((r) => r.kind)).toContain("but_peak");
  });

  it("says when the first place was best", () => {
    const moves = addTry(
      start(curve()),
      measurement("b", curve([90, -14])),
      "",
    );
    expect(compareTries(moves.tries)).toMatchObject({
      verdict: "stay",
      best: { id: "a" },
      against: { id: "b" },
    });
  });

  it("lists places that are as good, and takes the try out when it is deleted", () => {
    let moves = start(curve([90, -14]));
    moves = addTry(moves, measurement("b", curve([60, 1])), "");
    moves = addTry(moves, measurement("c", curve([70, 1])), "");
    const c = compareTries(moves.tries)!;
    expect(c.asGood).toHaveLength(1);
    expect(compareTries(removeTry(moves, "a").tries)!.verdict).toBe("unsure");
  });

  it("leaves out a try with noise in the bass, and gives no advice from it", () => {
    const noisy = {
      ...measurement("b", curve([60, -20])),
      trusted: [294, 9000] as [number, number],
    };
    let moves = addTry(start(curve()), noisy, "");
    let c = compareTries(moves.tries)!;
    expect(c.verdict).toBe("one");
    expect(c.noisy.map((t) => t.id)).toEqual(["b"]);
    expect(c.range[0]).toBe(30);
    expect(advice(moves)).toBeNull();
    moves = addTry(moves, measurement("c", curve([90, -14])), "");
    c = compareTries(moves.tries)!;
    expect(c.verdict).toBe("stay");
    // nothing but noise: no winner
    c = compareTries(
      addTry(
        addTry(noMoves(), noisy, ""),
        { ...noisy, id: "d", db: curve() },
        "",
      ).tries,
    )!;
    expect(c.verdict).toBe("unsure");
  });

  it("says which places were worse when the rest are alike", () => {
    let moves = addTry(start(curve([60, 1])), measurement("b", curve()), "");
    expect(compareTries(moves.tries)!.worse).toEqual([]);
    moves = addTry(moves, measurement("c", curve([90, -16])), "");
    const c = compareTries(moves.tries)!;
    expect(c.verdict).toBe("unsure");
    expect(c.worse.map((t) => t.id)).toEqual(["c"]);
  });

  it("learns from the same place measured twice how little a difference means", () => {
    const worse = curve([90, -11]);
    const moved = addTry(start(worse), measurement("b", curve([90, -5])), "");
    expect(compareTries(moved.tries)!.verdict).toBe("better");
    // the first place once more, and this time it was nearly as good
    const again = addTry(moved, measurement("c", curve([90, -5.5])), "", "a");
    const c = compareTries(again.tries)!;
    expect(c.margin).toBeGreaterThan(marginFor(3));
    expect(c.verdict).toBe("unsure");
  });

  it("warns about different microphones", () => {
    const moves = addTry(
      start(curve()),
      measurement("b", curve(), "Tablet"),
      "",
    );
    expect(compareTries(moves.tries)!.mixed).toBe(true);
  });

  it("holds in a simulated room: a place measured twice is no difference, a better one is", () => {
    const random = randomFrom(7);
    const verdictOf = (a: [number, number], b: [number, number]) => {
      const moves = addTry(
        start(measureAt(...a, 3, random)),
        measurement("b", measureAt(...b, 3, random)),
        "",
      );
      return compareTries(moves.tries)!.verdict;
    };
    const places: [number, number][] = [
      [0.5, 0.4],
      [0.9, 0.9],
      [1.3, 0.6],
      [0.6, 1.2],
      [2, 0.5],
    ];
    const same = places.flatMap((p) =>
      [1, 2, 3].map(() => verdictOf(p, [...p])),
    );
    expect(same.filter((v) => v !== "unsure").length).toBeLessThanOrEqual(1);
    // out of the hole at 115 Hz, towards the wall
    for (let i = 0; i < 3; i++)
      expect(verdictOf([0.9, 0.9], [0.5, 0.4])).toBe("better");
  });
});

describe("the suggestion", () => {
  it("is none before a measurement", () => {
    expect(advice(noMoves())).toBeNull();
  });

  it("blames the wall the room's drawing shows, or says what to measure", () => {
    const hole = start(curve([95, -12]));
    expect(advice(hole, { behindCm: 92, sideCm: 200 })).toEqual({
      kind: "behind",
      args: [expect.closeTo(95, -1), 90],
    });
    expect(advice(hole, { behindCm: 200, sideCm: 88 })!.kind).toBe("side");
    expect(advice(hole, { behindCm: 200, sideCm: 200 })!.kind).toBe(
      "elsewhere",
    );
    const guess = advice(hole)!;
    expect(guess.kind).toBe("behind_maybe");
    expect(guess.args[1]).toBe(90);
  });

  it("follows the level of the bass when there is no hole", () => {
    expect(advice(start(curve([45, 12])))!.kind).toBe("boomy");
    expect(
      advice(
        start(curve().map((v, i) => (RESPONSE_FREQS[i] < 400 ? v - 7 : v))),
      )!.kind,
    ).toBe("weak");
    expect(advice(start(curve()))!.kind).toBe("even");
  });

  it("goes on the same way after a gain, and back after a loss", () => {
    const bad = measurement("b", curve([90, -15]));
    const good = measurement("c", curve());
    expect(advice(addTry(addTry(noMoves(), bad, ""), good, ""))!.kind).toBe(
      "more",
    );
    expect(advice(addTry(addTry(noMoves(), good, ""), bad, ""))).toEqual({
      kind: "back",
      args: [1],
    });
  });

  it("is about the place the speaker stands in, also when its latest try is deleted", () => {
    let moves = start(curve([90, -14]));
    moves = addTry(moves, measurement("b", curve()), "");
    moves = addTry(moves, measurement("c", curve([90, -14])), "", "a");
    // it stands as in the first try, not in the better one
    expect(advice(removeTry(moves, "c"))!.kind).toBe("behind_maybe");
  });

  it("does not send it on towards a place that was worse", () => {
    let moves = start(curve());
    moves = addTry(moves, measurement("b", curve([90, -14])), "");
    moves = addTry(moves, measurement("c", curve()), "", "a");
    expect(advice(moves)!.kind).toBe("more");
    moves = addTry(moves, measurement("d", curve([70, -14])), "");
    moves = addTry(moves, measurement("e", curve()), "", "a");
    expect(advice(moves)!.kind).toBe("even");
  });

  it("does not call one best when none surely is", () => {
    let moves = start(curve([90, 1]));
    for (let i = 0; i < 4; i++)
      moves = addTry(moves, measurement(`m${i}`, curve([90, i % 2])), "");
    moves = addTry(moves, measurement("z", curve([90, -10])), "");
    expect(advice(moves)!.kind).toBe("enough_unsure");
  });

  it("says enough when many places did not beat an earlier one", () => {
    let moves = start(curve());
    for (let i = 0; i < 5; i++)
      moves = addTry(moves, measurement(`m${i}`, curve([90, -10 - i])), "");
    expect(advice(moves)).toEqual({ kind: "enough", args: [1] });
  });
});

describe("the tries", () => {
  it("are numbered on, know their place, and are added only once", () => {
    let moves = start(curve());
    moves = addTry(moves, measurement("b", curve()), "  20 cm  ud ");
    moves = addTry(moves, measurement("c", curve()), "", "b");
    moves = addTry(moves, measurement("c", curve()), "", "b");
    expect(moves.tries.map((t) => [t.n, t.note, t.place])).toEqual([
      [1, "", "a"],
      [2, "20 cm ud", "b"],
      [3, "", "b"],
    ]);
    // a deleted try does not move the speaker
    const moved = addTry(moves, measurement("e", curve()), "");
    expect(removeTry(moved, "e").now).toBe("e");
    expect(
      addTry(removeTry(moves, "c"), measurement("d", curve()), "").tries.at(-1)!
        .n,
    ).toBe(4);
  });

  it("keep the first and the best when there are too many", () => {
    let moves = start(curve());
    for (let i = 0; i < MAX_TRIES + 3; i++)
      moves = addTry(moves, measurement(`m${i}`, curve()), "", null, "m0");
    const ids = moves.tries.map((t) => t.id);
    expect(ids).toHaveLength(MAX_TRIES);
    expect(ids.slice(0, 2)).toEqual(["a", "m0"]);
    expect(ids.at(-1)).toBe(`m${MAX_TRIES + 2}`);
  });

  it("survive being stored, and nothing else gets in", () => {
    const moves = addTry(start(curve()), measurement("b", curve([50, 5])), "x");
    const all = { speaker: { ...moves, elsewhere: true }, none: noMoves() };
    const back = readMoves(JSON.parse(JSON.stringify(packMoves(all))));
    expect(Object.keys(back)).toEqual(["speaker"]);
    expect(back.speaker.tries.map((t) => [t.id, t.n, t.note])).toEqual([
      ["a", 1, ""],
      ["b", 2, "x"],
    ]);
    expect(back.speaker.elsewhere).toBe(true);
    expect(back.speaker.now).toBe("b");
    expect(back.speaker.fits).toBe("a");
    expect(back.speaker.tries[1].measurement.db[60]).toBeCloseTo(
      moves.tries[1].measurement.db[60],
      1,
    );
    expect(readMoves("x")).toEqual({});
    expect(
      readMoves({ rooms: { a: { tries: [{ n: 1 }, null] } } }).a.tries,
    ).toEqual([]);
  });

  it("set the room's older versions apart, but not the new one", () => {
    const version = (measurementId: string) => ({
      date: "2026-01-01",
      model: emptyModel(),
      chain: NO_CHAIN,
      measurementId,
    });
    let room = emptyRoom();
    for (const id of ["old", "new"]) {
      room = addMeasurement(room, measurement(id, curve()));
      room = addVersion(room, version(id)).room;
    }
    const after = setApartOlder(room, "new");
    const archived = (list: { archived?: boolean }[]) =>
      list.map((x) => !!x.archived);
    expect(archived(after.versions)).toEqual([true, false]);
    expect(archived(after.measurements)).toEqual([true, false]);
    expect(setApartOlder(room, "unknown")).toBe(room);
  });
});
