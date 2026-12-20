// Finding a taste with few questions. What the user would like best is a point in three
// directions (bass, treble, warmth); every answer makes some points more likely, and the next
// pair is the one whose answer says the most. Two pairs are asked again the other way round:
// without agreement there is no taste to report. Claude AI, 2026-12-20.
import type { EqTaste } from "../model";
import { AXES, FLAT_TASTE, isFlat, type TasteAxis } from "./curve";
import { TRY_MAX } from "./variants";

export type Choice = "first" | "second" | "same";
export interface Pair {
  /** in the order they are heard */
  first: EqTaste;
  second: EqTaste;
  /** asked before, as the round with this number */
  repeats?: number;
}
export interface Answer {
  pair: Pair;
  choice: Choice;
}
export type Outcome =
  | { kind: "taste"; taste: EqTaste }
  /** heard a difference, and liked it best as it is */
  | { kind: "neutral" }
  /** heard no difference in any pair */
  | { kind: "same" }
  /** answered the same pair differently */
  | { kind: "unclear" };

export interface Plan {
  /** pairs not asked before */
  fresh: number;
  /** how far apart the two of a pair are */
  gap: Record<TasteAxis, number>;
}
/** Seven short rounds. */
export const QUICK: Plan = { fresh: 5, gap: { bass: 6, treble: 6, warmth: 4 } };
/** A speaker that is silent for long between the two: the ear forgets, so larger differences
 *  and fewer of them. */
export const SLOW: Plan = { fresh: 4, gap: { bass: 8, treble: 8, warmth: 4 } };
const REPEATS = 2;
/** The first pair asked again comes after this many. */
const REPEAT_AFTER = 4;
export const roundsOf = (plan: Plan) => plan.fresh + REPEATS;

// ---------- what an answer says ----------
const SPREAD: Record<TasteAxis, number> = { bass: 3, treble: 3, warmth: 1.5 };
/** How strongly a difference pulls, per dB squared. */
const PULL: Record<TasteAxis, number> = {
  bass: 0.11,
  treble: 0.11,
  warmth: 0.35,
};
/** Width of "no difference". */
const UNDECIDED = 0.7;

const GRID: EqTaste[] = (() => {
  const steps = (max: number, step: number) =>
    Array.from({ length: (2 * max) / step + 1 }, (_, i) => i * step - max);
  const out: EqTaste[] = [];
  for (const bass of steps(6, 1))
    for (const treble of steps(6, 1))
      for (const warmth of steps(3, 1)) out.push({ bass, treble, warmth });
  return out;
})();
const PRIOR = GRID.map((g) =>
  Math.exp(-AXES.reduce((s, a) => s + (g[a] / SPREAD[a]) ** 2, 0) / 2),
);

const logistic = (x: number) => 1 / (1 + Math.exp(-x));
/** How much better `first` is than `second` for someone who likes `ideal`. */
const better = (ideal: EqTaste, { first, second }: Pair) =>
  AXES.reduce(
    (s, a) =>
      s + PULL[a] * ((second[a] - ideal[a]) ** 2 - (first[a] - ideal[a]) ** 2),
    0,
  );
/** The chance of each answer: first, second, no difference. */
function chances(ideal: EqTaste, pair: Pair): [number, number, number] {
  const d = better(ideal, pair);
  const first = logistic(d - UNDECIDED);
  const second = logistic(-d - UNDECIDED);
  return [first, second, 1 - first - second];
}
const INDEX: Record<Choice, 0 | 1 | 2> = { first: 0, second: 1, same: 2 };

/** How likely each point of the grid is after these answers (sums to 1). */
function belief(answers: Answer[]): number[] {
  const p = PRIOR.map((prior, i) =>
    answers.reduce(
      (v, a) => v * chances(GRID[i], a.pair)[INDEX[a.choice]],
      prior,
    ),
  );
  const total = p.reduce((s, v) => s + v, 0);
  return p.map((v) => v / total);
}
const mean = (p: number[], axis: TasteAxis) =>
  p.reduce((s, v, i) => s + v * GRID[i][axis], 0);

const entropy = (p: number[]) =>
  -p.reduce((s, v) => s + (v > 0 ? v * Math.log(v) : 0), 0);
/** How much the answer to a pair is expected to say. */
function worth(p: number[], pair: Pair): number {
  const total = [0, 0, 0];
  let known = 0;
  p.forEach((v, i) => {
    const c = chances(GRID[i], pair);
    c.forEach((x, k) => (total[k] += v * x));
    known += v * entropy(c);
  });
  return entropy(total) - known;
}

// ---------- the next pair ----------
/** Pairs as good as this are drawn from at random. */
const ALMOST = 0.97;
export const sameSound = (a?: EqTaste | null, b?: EqTaste | null) =>
  !!a && !!b && AXES.every((x) => a[x] === b[x]);
const samePair = (a: Pair, b: Pair) =>
  (sameSound(a.first, b.first) && sameSound(a.second, b.second)) ||
  (sameSound(a.first, b.second) && sameSound(a.second, b.first));

const CENTRES = [-2, -1, 0, 1, 2];

/** Pairs that differ in one direction, around what is believed so far. `up` is the order: the
 *  one with less first. */
function candidates(p: number[], plan: Plan, up: boolean): Pair[] {
  const near = { ...FLAT_TASTE };
  for (const axis of AXES) near[axis] = Math.round(mean(p, axis)) || 0;
  return AXES.flatMap((axis) =>
    CENTRES.flatMap((centre): Pair[] => {
      const low = near[axis] + centre - plan.gap[axis] / 2;
      const high = low + plan.gap[axis];
      if (low < -TRY_MAX[axis] || high > TRY_MAX[axis]) return [];
      const less = { ...near, [axis]: low };
      const more = { ...near, [axis]: high };
      return [
        up ? { first: less, second: more } : { first: more, second: less },
      ];
    }),
  );
}

/** A pair with a clear answer to ask again, the other way round; the last one asked only when
 *  `last` says there is no other. */
function again(answers: Answer[], p: number[], last = false): Pair | null {
  const asked = new Set(answers.map((a) => a.pair.repeats));
  let best: Pair | null = null;
  let most = 0;
  answers.forEach((a, i) => {
    if (a.choice === "same" || a.pair.repeats !== undefined || asked.has(i))
      return;
    if (i === answers.length - 1 && !last) return;
    const clear = Math.abs(
      p.reduce((s, v, k) => s + v * better(GRID[k], a.pair), 0),
    );
    if (clear <= most) return;
    most = clear;
    best = { first: a.pair.second, second: a.pair.first, repeats: i };
  });
  return best;
}

type Agreement = "agreed" | "opposite" | "undecided";
function agreements(answers: Answer[]): Agreement[] {
  return answers.flatMap(({ pair, choice }): Agreement[] => {
    if (pair.repeats === undefined) return [];
    if (choice === "same") return ["undecided"];
    // turned round, so the same sound is now the other one
    return [answers[pair.repeats].choice === choice ? "opposite" : "agreed"];
  });
}

/** The next pair, or null when there is nothing more to ask. */
export function nextPair(
  answers: Answer[],
  plan: Plan,
  random: () => number = Math.random,
): Pair | null {
  const checks = agreements(answers);
  if (checks.includes("opposite")) return null;
  const fresh = answers.length - checks.length;
  const p = belief(answers);
  if (fresh >= REPEAT_AFTER && checks.length < fresh - REPEAT_AFTER + 1) {
    const pair = again(answers, p);
    if (pair) return pair;
  }
  if (fresh >= plan.fresh) {
    // one more check while there is anything to check
    return checks.length < REPEATS
      ? (again(answers, p) ?? again(answers, p, !checks.length))
      : null;
  }
  // the order is drawn before the pair, so neither says anything about the other
  const list = candidates(p, plan, random() < 0.5)
    .filter((c) => !answers.some((a) => samePair(a.pair, c)))
    .map((pair) => ({ pair, value: worth(p, pair) }));
  const best = Math.max(...list.map((c) => c.value));
  const top = list.filter((c) => c.value >= best * ALMOST);
  return top[Math.floor(random() * top.length)].pair;
}

// ---------- the result ----------
/** A direction is only named when its side is this likely. */
const SURE = 0.75;
const STEP_DB = 0.5;
/** Less than this is not heard as a difference. */
const NEGLIGIBLE: Record<TasteAxis, number> = {
  bass: 1.5,
  treble: 1.5,
  warmth: 1,
};

export function outcome(answers: Answer[]): Outcome {
  if (answers.every((a) => a.choice === "same")) return { kind: "same" };
  const checks = agreements(answers);
  if (checks.includes("opposite") || !checks.includes("agreed"))
    return { kind: "unclear" };
  const p = belief(answers);
  const taste = { ...FLAT_TASTE };
  for (const axis of AXES) {
    const m = mean(p, axis);
    const side = p.reduce((s, v, i) => s + (GRID[i][axis] * m > 0 ? v : 0), 0);
    const even = p.reduce((s, v, i) => s + (GRID[i][axis] === 0 ? v : 0), 0);
    if (Math.abs(m) >= NEGLIGIBLE[axis] && side + even / 2 >= SURE)
      taste[axis] = Math.round(m / STEP_DB) * STEP_DB;
  }
  return isFlat(taste) ? { kind: "neutral" } : { kind: "taste", taste };
}
