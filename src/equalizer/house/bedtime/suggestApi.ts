// Story suggestions, the part that asks Music Assistant: search (for the user bedtime plays as,
// on their own music account where it is known), what the setup's playlists hold already, the
// Music Assistant playlists one may add to, adding, and a preview. Claude AI, 2026-12-21.
import { api } from "@/plugins/api";
import {
  MediaType,
  QueueOption,
  type Playlist,
  type SearchResults,
  type Track,
} from "@/plugins/api/interfaces";
import type { Bedtime, Suggestion } from "./data";
import { playFor } from "./run";
import {
  MAX_ROUNDS,
  pickSuggestions,
  playlistId,
  SEARCH_LIMIT,
  searchWords,
  SUGGEST_MAX,
  SUGGEST_MIN,
  keysOfSuggestion,
  trackKeys,
  uriForPlaylist,
  WORDS_PER_ROUND,
} from "./suggest";

const PAGE = 500;
const MAX_TRACKS = 3000;
const PLAYLISTS = 500;
const BUILTIN = "builtin";

export interface SearchAs {
  /** the user to search for (impersonation); null for the signed-in user */
  user: string | null;
  /** the music accounts to search; undefined for all the user may use */
  providers?: string[];
}

function search(q: string, as: SearchAs): Promise<SearchResults> {
  return api.sendCommand<SearchResults>(
    "music/search",
    {
      search_query: q,
      media_types: [MediaType.TRACK],
      limit: SEARCH_LIMIT,
      ...(as.providers?.length ? { providers: as.providers } : {}),
      ...(as.user ? { user: as.user } : {}),
    },
    { suppressGlobalError: true },
  );
}

/** New suggestions: a few search words at a time, until there are enough. Throws when not one
 *  search worked. */
export async function findSuggestions(o: {
  age: number;
  turn: number;
  known: Set<string>;
  as: SearchAs;
}): Promise<Suggestion[]> {
  const words = searchWords(o.age, o.turn);
  const known = new Set(o.known);
  const out: Suggestion[] = [];
  let worked = false;
  let failure: unknown = null;
  for (let round = 0; round < MAX_ROUNDS; round++) {
    const batch = words.slice(
      round * WORDS_PER_ROUND,
      (round + 1) * WORDS_PER_ROUND,
    );
    if (!batch.length) break;
    const results = await Promise.all(
      batch.map((q) =>
        search(q, o.as).catch((err: unknown) => {
          failure = err;
          return null;
        }),
      ),
    );
    for (const r of results) {
      if (!r) continue;
      worked = true;
      const found = pickSuggestions(r.tracks ?? [], {
        age: o.age,
        known,
        max: SUGGEST_MAX - out.length,
      });
      for (const s of found) {
        out.push(s);
        keysOfSuggestion(s).forEach((k) => known.add(k));
      }
    }
    if (out.length >= SUGGEST_MIN) break;
  }
  if (!worked && failure) throw failure;
  return out;
}

/** The keys of everything in the playlists. */
export async function keysInPlaylists(uris: string[]): Promise<Set<string>> {
  const keys = new Set<string>();
  for (const uri of new Set(uris)) {
    const id = playlistId(uri);
    if (!id) continue;
    for (let offset = 0; offset < MAX_TRACKS; offset += PAGE) {
      const page = await api.getPlaylistTracks(
        id,
        "library",
        false,
        undefined,
        undefined,
        PAGE,
        offset,
      );
      for (const t of page) trackKeys(t as Track).forEach((k) => keys.add(k));
      if (page.length < PAGE) break;
    }
  }
  return keys;
}

/** The playlist choices of a setup. */
export const setupPlaylists = (b: Bedtime) =>
  b.choices.filter((c) => c.mediaType === MediaType.PLAYLIST).map((c) => c.uri);

export interface ListTarget {
  uri: string;
  name: string;
}

const isBuiltin = (p: Playlist) =>
  p.provider_mappings.some((m) => m.provider_domain === BUILTIN);

/** Music Assistant's own playlists one may add to, the setup's own first. */
export async function addableLists(first: string[]): Promise<ListTarget[]> {
  const all = await api.getLibraryPlaylists(undefined, undefined, PLAYLISTS);
  const lists = all
    .filter((p) => p.is_editable && isBuiltin(p))
    .map((p) => ({ uri: p.uri, name: p.name }));
  const rank = (uri: string) => {
    const at = first.indexOf(uri);
    return at < 0 ? first.length : at;
  };
  return lists.sort((a, b) => rank(a.uri) - rank(b.uri));
}

/** Adds the suggestion to the playlist, as the signed-in user; false when the user has no
 *  account of the service it is on (Music Assistant would leave it out). */
export async function addToList(
  s: Suggestion,
  listUri: string,
  visible: string[],
): Promise<boolean> {
  const id = playlistId(listUri);
  const uri = uriForPlaylist(s, visible);
  if (!id || !uri) return false;
  await api.addPlaylistTracks(id, [uri]);
  return true;
}

/** Plays the suggestion now in a room, keeping the queue: as the signed-in user on their own
 *  account of the service, else for the user it was found for. */
export function preview(
  s: Suggestion,
  room: string,
  visible: string[],
  user: string | null,
): Promise<void> {
  const own = uriForPlaylist(s, visible);
  return own
    ? playFor(room, own, QueueOption.PLAY, null)
    : playFor(room, s.uri, QueueOption.PLAY, user);
}
