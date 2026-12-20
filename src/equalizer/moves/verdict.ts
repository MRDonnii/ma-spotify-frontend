// Which try was best, why, and whether the difference is more than what measuring the same
// place twice with a hand-held phone gives. Claude AI, 2026-12-20.
import { correctedDb, deviceKey, type MicProfile } from "../measure/micProfile";
import { bassFigures, bassHeard, bassRange, type BassFigures } from "./score";
import type { Try } from "./tries";

/** How much the score may differ between two measurements of one place (19 times of 20), from
 *  a simulated room with the phone within 12 cm of the same spots: 1.7 for one position, 0.6
 *  for three, 0.5 for five. A real room also has people and furniture in it. */
const ONE_POSITION_MARGIN = 2;
const LEAST_MARGIN = 1;
export const marginFor = (positions: number) =>
  Math.max(LEAST_MARGIN, ONE_POSITION_MARGIN / Math.sqrt(positions));

/** What a single figure must change by before it is worth mentioning, per dB of margin. */
const REASON = { dip: 3, uneven: 0.6, peak: 2, level: 1.5 } as const;

export type Verdict =
  /** nothing to compare yet */
  | "one"
  /** no difference that is sure */
  | "unsure"
  /** it was best where it stood first */
  | "stay"
  | "better";
export type ReasonKind =
  "dip" | "even" | "fuller" | "calmer" | "peak" | "but_peak" | "but_weaker";
export interface Reason {
  kind: ReasonKind;
  /** figures for the text: Hz and dB, rounded by whoever shows them */
  freq?: number;
  from: number;
  to: number;
}
export interface Comparison {
  verdict: Verdict;
  range: [number, number];
  figures: Record<string, BassFigures>;
  best: Try;
  /** what the best is held against: the first place, or the runner-up when that one is best */
  against: Try | null;
  /** other places as good as the best, as far as can be told */
  asGood: Try[];
  /** places that are surely worse than the best */
  worse: Try[];
  /** tries with too much noise in the bass to count */
  noisy: Try[];
  reasons: Reason[];
  /** smallest difference in score that means something */
  margin: number;
  /** measured with different phones or microphones */
  mixed: boolean;
}

interface Place {
  id: string;
  tries: Try[];
  score: number;
}

const average = (v: number[]) => v.reduce((s, x) => s + x, 0) / v.length;

function reasonsFor(
  best: BassFigures,
  other: BassFigures,
  margin: number,
): Reason[] {
  const out: Reason[] = [];
  const add = (kind: ReasonKind, from: number, to: number, freq?: number) =>
    out.push({ kind, from, to, ...(freq ? { freq } : {}) });
  if (best.dip.db - other.dip.db >= REASON.dip * margin)
    add("dip", other.dip.db, best.dip.db, other.dip.freq);
  if (other.uneven - best.uneven >= REASON.uneven * margin)
    add("even", other.uneven, best.uneven);
  const closer = Math.abs(other.level) - Math.abs(best.level);
  if (closer >= REASON.level * margin)
    add(other.level < 0 ? "fuller" : "calmer", other.level, best.level);
  if (other.peak.db - best.peak.db >= REASON.peak * margin)
    add("peak", other.peak.db, best.peak.db, other.peak.freq);
  if (best.peak.db - other.peak.db >= REASON.peak * margin)
    add("but_peak", other.peak.db, best.peak.db, best.peak.freq);
  if (best.level < 0 && other.level - best.level >= REASON.level * margin)
    add("but_weaker", other.level, best.level);
  return out;
}

/** Null without a try. */
export function compareTries(
  tries: Try[],
  mics: Record<string, MicProfile> = {},
): Comparison | null {
  if (!tries.length) return null;
  const noisy = tries.filter((t) => !bassHeard(t.measurement.trusted));
  const allNoisy = noisy.length === tries.length;
  const counted = allNoisy ? tries : tries.filter((t) => !noisy.includes(t));
  const db = (t: Try) => correctedDb(t.measurement, mics);
  const range = bassRange(
    counted.map((t) => ({ db: db(t), trusted: t.measurement.trusted })),
  );
  const figures = Object.fromEntries(
    tries.map((t) => [t.id, bassFigures(db(t), range)]),
  );
  const score = (t: Try) => figures[t.id].score;

  const places: Place[] = [];
  for (const t of counted) {
    const place = places.find((p) => p.id === t.place);
    if (place) place.tries.push(t);
    else places.push({ id: t.place, tries: [t], score: 0 });
  }
  // measured twice in one place: then it is known how much this phone and hand differ
  let seen = 0;
  for (const p of places) {
    const scores = p.tries.map(score);
    p.score = average(scores);
    seen = Math.max(seen, Math.max(...scores) - Math.min(...scores));
  }
  const margin = Math.max(
    seen,
    ...counted.map((t) => marginFor(t.measurement.positions)),
  );
  /** the try that shows a place best: its lowest score */
  const shown = (p: Place) =>
    p.tries.reduce((a, b) => (score(b) < score(a) ? b : a));

  const start = places[0];
  const ranked = [...places].sort((a, b) => a.score - b.score);
  const best = ranked[0];
  const against = best === start ? ranked[1] : start;
  const gain = against && !allNoisy ? against.score - best.score : 0;
  return {
    verdict: !against
      ? "one"
      : gain <= margin
        ? "unsure"
        : best === start
          ? "stay"
          : "better",
    range,
    figures,
    best: shown(best),
    against: against ? shown(against) : null,
    asGood: ranked
      .slice(1)
      .filter((p) => p.score - best.score <= margin)
      .map(shown),
    worse: allNoisy
      ? []
      : ranked.filter((p) => p.score - best.score > margin).map(shown),
    noisy,
    reasons:
      against && gain > margin
        ? reasonsFor(
            figures[shown(best).id],
            figures[shown(against).id],
            margin,
          )
        : [],
    margin,
    mixed:
      new Set(
        counted.map((t) =>
          t.measurement.calibrated ? "" : deviceKey(t.measurement.device),
        ),
      ).size > 1,
  };
}
