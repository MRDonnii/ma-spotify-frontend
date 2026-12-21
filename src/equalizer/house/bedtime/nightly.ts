// "Something new each night": a playlist or album starts at a random story the room has not
// started with in the last two weeks (or, in a shorter list, not before all the others), and
// goes on in order from there; the parts of one story ("part 1", "chapter 2", "1/3") stay
// together, so it always starts at the first of them. A podcast starts a random episode not
// heard to the end and not started lately. What was started is kept in the choice (bounded).
// Pure, so it is tested without a server. Claude AI, 2026-12-21.
import { MAX_STARTED, type Started } from "./data";

/** how many nights a start is not repeated, when the list is long enough */
export const NEW_NIGHTS = 14;
/** how many tracks from the top of the list are added after its end, to go on with */
export const MAX_WRAP = 30;

const DAY_MS = 86_400_000;
// "part 2", "del 2", "chapter 3", "kapitel 3", and "2/5", "2 af 5", "2 of 5"
// letters such as ø and å are no word characters in JS, so the word edges are spelled out
const PART = new RegExp(
  "(?<![\\p{L}\\p{N}])(?:part|del|chapter|kapitel|ch\\.)\\s*\\d+(?:\\s*(?:/|af|of)\\s*\\d+)?(?![\\p{L}\\p{N}])" +
    "|(?<![\\p{L}\\p{N}])\\d+\\s*(?:/|af|of)\\s*\\d+(?![\\p{L}\\p{N}])",
  "iu",
);

/** The story a title is a part of, or null when it is no numbered part. */
export function storyOf(title: string): string | null {
  if (!PART.test(title)) return null;
  return title
    .replace(PART, " ")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

export interface ListItem {
  key: string;
  name: string;
}

/** The items a story starts with: every item, but of the parts of one story in a row only the
 *  first. */
export function storyStarts(items: ListItem[]): string[] {
  const out: string[] = [];
  let previous: string | null = null;
  for (const item of items) {
    const story = storyOf(item.name);
    if (story === null || story !== previous) out.push(item.key);
    previous = story;
  }
  return out;
}

const dayNumber = (night: string) =>
  Math.round(Date.parse(`${night}T00:00:00Z`) / DAY_MS);

/** What was started in the last `nights` nights up to `night`, the latest first, each once. */
export function recentStarts(
  started: Started[],
  night: string,
  nights = NEW_NIGHTS,
): string[] {
  const today = dayNumber(night);
  const out: string[] = [];
  for (let i = started.length - 1; i >= 0; i--) {
    const age = today - dayNumber(started[i].night);
    if (age < 0 || age >= nights || out.includes(started[i].item)) continue;
    out.push(started[i].item);
  }
  return out;
}

/** What to start with tonight: the same as earlier tonight, else a random one of `candidates`
 *  not started lately; in a list shorter than that, the ones started longest ago. */
export function pickNew(
  candidates: string[],
  started: Started[],
  night: string,
  random: () => number = Math.random,
): string | null {
  if (!candidates.length) return null;
  const latest = started[started.length - 1];
  if (latest?.night === night && candidates.includes(latest.item))
    return latest.item;
  const avoid = new Set(
    recentStarts(started, night)
      .filter((x) => candidates.includes(x))
      .slice(0, candidates.length - 1),
  );
  const free = candidates.filter((c) => !avoid.has(c));
  return free[Math.min(free.length - 1, Math.floor(random() * free.length))];
}

/** The starts with tonight's: one per night, the oldest dropped past the limit. */
export function withStart(
  started: Started[],
  night: string,
  item: string,
): Started[] {
  return [...started.filter((s) => s.night !== night), { night, item }].slice(
    -MAX_STARTED,
  );
}

/** The tracks from the top of the list up to the start, to add after the end. */
export function wrapAround(keys: string[], start: string, max = MAX_WRAP) {
  const at = keys.indexOf(start);
  return at <= 0 ? [] : keys.slice(0, Math.min(at, max));
}

export interface EpisodeLike {
  uri: string;
  fully_played?: boolean | null;
}

/** The episodes to choose from: the ones not heard to the end, or all when every one was. */
export function episodeCandidates(episodes: EpisodeLike[]): string[] {
  const open = episodes.filter((e) => !e.fully_played).map((e) => e.uri);
  return open.length ? open : episodes.map((e) => e.uri);
}
