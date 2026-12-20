// The search against listeners that only exist here: some with a taste, some who guess.
// Claude AI, 2026-12-20.
import { describe, expect, it } from "vitest";
import type { EqTaste } from "../model";
import { AXES, FLAT_TASTE } from "./curve";
import {
  nextPair,
  outcome,
  QUICK,
  roundsOf,
  sameSound,
  SLOW,
  type Answer,
  type Choice,
  type Pair,
  type Plan,
} from "./search";
import { TRY_MAX } from "./variants";

/** The same numbers every time. */
function numbers(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
type Listener = (pair: Pair, random: () => number) => Choice;

/** Likes what is nearest to `ideal`, hears differences with some doubt. */
const likes =
  (ideal: EqTaste, doubt = 1): Listener =>
  (pair, random) => {
    const far = (t: EqTaste) =>
      Math.hypot(
        t.bass - ideal.bass,
        t.treble - ideal.treble,
        2 * (t.warmth - ideal.warmth),
      );
    const noise = (random() + random() + random() - 1.5) * doubt;
    const d = far(pair.second) - far(pair.first) + noise;
    return Math.abs(d) < 0.7 ? "same" : d > 0 ? "first" : "second";
  };
const guesses: Listener = (_, random) => (random() < 0.5 ? "first" : "second");

function run(listener: Listener, seed: number, plan: Plan = QUICK) {
  const random = numbers(seed);
  const answers: Answer[] = [];
  for (
    let pair = nextPair(answers, plan, random);
    pair;
    pair = nextPair(answers, plan, random)
  ) {
    answers.push({ pair, choice: listener(pair, random) });
    if (answers.length > 20) throw new Error("never ends");
  }
  return { answers, result: outcome(answers) };
}
const tastes = (all: ReturnType<typeof run>[]) =>
  all.flatMap((r) => (r.result.kind === "taste" ? [r.result.taste] : []));
const runs = (listener: Listener, plan?: Plan) =>
  Array.from({ length: 20 }, (_, i) => run(listener, i + 1, plan));

describe("the taste search", () => {
  it.each([
    ["more bass", { bass: 4, treble: 0, warmth: 0 }, "bass", 1],
    ["less bass", { bass: -4, treble: 0, warmth: 0 }, "bass", -1],
    ["more treble", { bass: 0, treble: 4, warmth: 0 }, "treble", 1],
    ["a warm sound", { bass: 0, treble: 0, warmth: 2.5 }, "warmth", 1],
  ] as const)("finds someone who likes %s", (_name, ideal, axis, side) => {
    const all = runs(likes(ideal));
    const found = tastes(all);
    expect(found.length).toBeGreaterThan(all.length * 0.8);
    for (const taste of found) {
      expect(taste[axis] * side).toBeGreaterThan(0);
      expect(Math.abs(taste[axis] - ideal[axis])).toBeLessThanOrEqual(2);
    }
  });

  it("finds two directions at once, also with few rounds", () => {
    for (const plan of [QUICK, SLOW]) {
      const all = runs(likes({ bass: 4, treble: -3, warmth: 0 }), plan);
      const found = tastes(all);
      expect(found.length).toBeGreaterThan(all.length * 0.8);
      for (const taste of found) {
        expect(taste.bass).toBeGreaterThan(0);
        expect(taste.treble).toBeLessThan(0);
      }
    }
  });

  it("does not invent a taste for someone who likes it as it is", () => {
    const found = tastes(runs(likes(FLAT_TASTE)));
    expect(found.length).toBeLessThan(5);
  });

  it("says so when the answers do not agree: most who guess get no taste", () => {
    const all = runs(guesses);
    expect(tastes(all).length).toBeLessThan(all.length * 0.4);
    expect(all.some((r) => r.result.kind === "unclear")).toBe(true);
  });

  it("finds out someone who always takes the first or the second", () => {
    for (const choice of ["first", "second"] as const)
      for (const r of runs(() => choice)) {
        expect(r.result.kind).toBe("unclear");
        expect(r.answers.length).toBeLessThan(roundsOf(QUICK));
      }
  });

  it("hears no difference: stops, and reports none", () => {
    const r = run(() => "same", 1);
    expect(r.result).toEqual({ kind: "same" });
    expect(r.answers).toHaveLength(QUICK.fresh);
  });

  it("asks 5 to 7 times, twice about a pair from before, turned round", () => {
    for (const r of runs(likes({ bass: 3, treble: 0, warmth: 0 }))) {
      expect(r.answers.length).toBeGreaterThanOrEqual(5);
      expect(r.answers.length).toBeLessThanOrEqual(roundsOf(QUICK));
      r.answers.forEach(({ pair }, i) => {
        if (pair.repeats === undefined) return;
        const before = r.answers[pair.repeats].pair;
        expect(pair.repeats).toBeLessThan(i - 1);
        expect(sameSound(pair.first, before.second)).toBe(true);
        expect(sameSound(pair.second, before.first)).toBe(true);
      });
      expect(
        r.answers.filter((a) => a.pair.repeats !== undefined).length,
      ).toBeLessThanOrEqual(2);
    }
  });

  it("asks again before it says that answers disagree", () => {
    // only the very last pair is heard as different, and then not any more
    for (let seed = 1; seed < 20; seed++) {
      let n = 0;
      const { answers, result } = run(
        () => (++n === QUICK.fresh ? "first" : "same"),
        seed,
      );
      expect(answers.some((a) => a.pair.repeats !== undefined)).toBe(true);
      expect(result.kind).toBe("unclear");
    }
  });

  it("always has a pair within reach, whatever is answered", () => {
    const CHOICES: Choice[] = ["first", "second", "same"];
    for (const plan of [QUICK, SLOW])
      for (let seed = 0; seed < 27; seed++) {
        let n = 0;
        const { answers } = run(
          () => CHOICES[Math.floor(seed / 3 ** n++) % 3],
          seed,
          plan,
        );
        for (const { pair } of answers)
          for (const t of [pair.first, pair.second])
            for (const a of AXES)
              expect(Math.abs(t[a])).toBeLessThanOrEqual(TRY_MAX[a]);
      }
  });

  it("changes one thing at a time, in an order that is drawn", () => {
    const firstIsMore = runs(likes(FLAT_TASTE)).map(({ answers }) => {
      const { first, second } = answers[0].pair;
      const changed = AXES.filter((a) => first[a] !== second[a]);
      expect(changed).toHaveLength(1);
      return first[changed[0]] > second[changed[0]];
    });
    expect(new Set(firstIsMore).size).toBe(2);
  });
});
