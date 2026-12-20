// Story suggestions, the pure part: which search words for an age, what a found track is known
// by (the same on every account of a streaming service, since the item id is the service's
// own), and what is left out: what the family has already, what was shown or declined before,
// clips under three minutes, songs, scary titles for the young and titles that are plainly not
// Danish. Tested without a server. Claude AI, 2026-12-21.
import { getMediaItemImage } from "@/helpers/utils";
import {
  ImageType,
  type ProviderMapping,
  type Track,
} from "@/plugins/api/interfaces";
import { MAX_REMEMBERED, type Suggestion, type SuggestState } from "./data";
import {
  DANISH_WORDS,
  FOREIGN_WORDS,
  SCARY_AGE,
  SCARY_WORDS,
  SEARCH_WORDS,
  SONG_WORDS,
  type SearchWord,
} from "./suggestWords";

export const MIN_SECONDS = 180;
export const SUGGEST_MIN = 5;
export const SUGGEST_MAX = 10;
export const WORDS_PER_ROUND = 4;
export const MAX_ROUNDS = 3;
export const SEARCH_LIMIT = 20;
export const REFRESH_EVERY_MS = 7 * 24 * 3_600_000;

/** Lower case words, separated by single spaces. */
export const normalize = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

/** Whether the text holds one of the words or phrases as whole words. */
export function hasWord(text: string, words: readonly string[]): boolean {
  const padded = ` ${normalize(text)} `;
  return words.some((w) => padded.includes(` ${normalize(w)} `));
}

const count = (tokens: string[], words: Set<string>) =>
  tokens.filter((t) => words.has(t)).length;
const DANISH = new Set(DANISH_WORDS);
const FOREIGN = new Set(FOREIGN_WORDS);

/** The title's language, where it can be told from its words and letters. */
export function language(text: string): "da" | "other" | "unknown" {
  const norm = normalize(text);
  const tokens = norm.split(" ").filter(Boolean);
  const danish = count(tokens, DANISH) + (/[æøå]/.test(norm) ? 1 : 0);
  const foreign = count(tokens, FOREIGN) + (/[äöüß]/.test(norm) ? 2 : 0);
  if (danish > foreign) return "da";
  if (foreign > danish) return "other";
  return "unknown";
}

export const isScary = (text: string) => {
  const norm = normalize(text);
  return SCARY_WORDS.some((w) => norm.includes(w));
};

export const looksLikeSong = (text: string) => hasWord(text, SONG_WORDS);

const forAge = (w: SearchWord, age: number) =>
  (w.min === undefined || age >= w.min) &&
  (w.max === undefined || age <= w.max);

/** The search words for the age, every one, starting at the turn's place so each search takes
 *  the next ones first. */
export function searchWords(
  age: number,
  turn: number,
  words: SearchWord[] = SEARCH_WORDS,
): string[] {
  const list = words.filter((w) => forAge(w, age)).map((w) => w.q);
  if (!list.length) return [];
  const start = (turn * WORDS_PER_ROUND) % list.length;
  return [...list.slice(start), ...list.slice(0, start)];
}

type Mapped = Pick<Track, "uri" | "name"> & {
  provider_mappings?: Pick<ProviderMapping, "provider_domain" | "item_id">[];
};

/** A uri's provider part without the account: a service's domain. */
const domainOf = (provider: string) => provider.split("--")[0];

export const nameKey = (name: string) => `name:${normalize(name)}`;

/** What a track is known by: its id on each service, then its name. */
export function trackKeys(t: Mapped): string[] {
  const keys = (t.provider_mappings ?? []).map(
    (m) => `${m.provider_domain}:${m.item_id}`,
  );
  const m = /^([^:]+):\/\/[^/]+\/(.+)$/.exec(t.uri ?? "");
  if (m && m[1] !== "library") keys.push(`${domainOf(m[1])}:${m[2]}`);
  if (t.name) keys.push(nameKey(t.name));
  return [...new Set(keys)];
}

export interface PickOptions {
  age: number;
  /** keys of what the family has already, or was shown or declined */
  known: Set<string>;
  max: number;
}

/** The suggestions among found tracks, in the order found. */
export function pickSuggestions(found: Track[], o: PickOptions): Suggestion[] {
  const out: Suggestion[] = [];
  const taken = new Set<string>();
  for (const t of found) {
    if (out.length >= o.max) break;
    const keys = trackKeys(t);
    if (!keys.length || keys.some((k) => o.known.has(k) || taken.has(k)))
      continue;
    if (!t.duration || t.duration < MIN_SECONDS) continue;
    const title = `${t.name} ${t.version ?? ""} ${t.album?.name ?? ""}`;
    if (looksLikeSong(title)) continue;
    if (o.age < SCARY_AGE && isScary(title)) continue;
    if (language(title) === "other") continue;
    keys.forEach((k) => taken.add(k));
    out.push({
      key: keys[0],
      uri: t.uri,
      name: t.name,
      by: (t.artists ?? []).map((a) => a.name).join(", "),
      seconds: Math.round(t.duration),
      image: getMediaItemImage(t, ImageType.THUMB) ?? null,
    });
  }
  return out;
}

/** Whether it is time to search by itself again. */
export const dueForRefresh = (at: number, now: number) =>
  now - at >= REFRESH_EVERY_MS;

const remember = (list: string[], keys: string[]) =>
  [...new Set([...list, ...keys])].slice(-MAX_REMEMBERED);
export const keysOfSuggestion = (s: Suggestion) => [s.key, nameKey(s.name)];
const keysOf = keysOfSuggestion;

/** After a search: what was on the list counts as shown, the new ones take its place. */
export const afterSearch = (
  state: SuggestState,
  list: Suggestion[],
  now: number,
): SuggestState => ({
  ...state,
  at: now,
  turn: state.turn + 1,
  shown: remember(state.shown, state.list.flatMap(keysOf)),
  list,
});

/** One suggestion off the list: declined, or added (then shown). */
export function without(
  state: SuggestState,
  key: string,
  declined: boolean,
): SuggestState {
  const s = state.list.find((x) => x.key === key);
  if (!s) return state;
  const keys = keysOf(s);
  return {
    ...state,
    list: state.list.filter((x) => x.key !== key),
    shown: declined ? state.shown : remember(state.shown, keys),
    declined: declined ? remember(state.declined, keys) : state.declined,
  };
}

/** Everything already known for a setup: what is in its lists, shown and declined. */
export const knownKeys = (state: SuggestState, inLists: Iterable<string>) =>
  new Set([
    ...inLists,
    ...state.shown,
    ...state.declined,
    // what is on the list now is replaced by new ones, never by the same again
    ...state.list.flatMap(keysOf),
  ]);

/** The uri to add to a Music Assistant playlist as the signed-in user, who may not see the
 *  account it was found on: their own account of the same service then, by the service's
 *  domain. `visible` is the user's music sources (empty: all); null when they have none of it. */
export function uriForPlaylist(
  s: Pick<Suggestion, "uri" | "key">,
  visible: string[],
): string | null {
  const m = /^([^:]+):\/\/([^/]+)\/(.+)$/.exec(s.uri);
  if (!m) return null;
  const [, provider, type] = m;
  if (!visible.length || !provider.includes("--") || visible.includes(provider))
    return s.uri;
  const at = s.key.indexOf(":");
  const domain = s.key.slice(0, at);
  const id = s.key.slice(at + 1);
  if (at <= 0 || domain === "name") return null;
  return visible.some((v) => domainOf(v) === domain)
    ? `${domain}://${type}/${id}`
    : null;
}

/** A library playlist's id from its uri, for adding to it. */
export function playlistId(uri: string): string | null {
  const m = /^library:\/\/playlist\/(.+)$/.exec(uri);
  return m ? m[1] : null;
}
