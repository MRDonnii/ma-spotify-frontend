import type { Album, Artist, ItemMapping } from "@/plugins/api/interfaces";

/**
 * "Nye udgivelser til dig": Spotify's Release Radar built from what the
 * server already offers. The pure parts live here (ranking the artists,
 * picking the catalog to ask, filtering, sorting and de-duplicating the
 * releases); useNewReleases.ts does the fetching and caching.
 */

const DAY_MS = 86_400_000;

/** How far back a release still counts as new. */
export const NEW_RELEASE_WINDOW_DAYS = 365;
/** Releases dated a little ahead (pre-saves, time zones) still show. */
const FUTURE_GRACE_DAYS = 2;
/** A busy artist gets at most this many releases, so one does not fill the row. */
export const MAX_RELEASES_PER_ARTIST = 3;
/** A release only known by its year counts as of the 1st of July. */
const YEAR_ONLY_MONTH = 6;

export interface ArtistRef {
  item_id: string;
  provider: string;
}

/**
 * The artists to look up, most relevant first: the lists are interleaved
 * (first of each, then the second of each, ...) so recent listening,
 * favourites and play counts all get a say, and every artist appears once.
 */
export function rankArtists<T extends ArtistRef>(
  lists: T[][],
  max: number,
): T[] {
  const seen = new Set<string>();
  const ranked: T[] = [];
  const longest = Math.max(0, ...lists.map((list) => list.length));
  for (let i = 0; i < longest && ranked.length < max; i++) {
    for (const list of lists) {
      const artist = list[i];
      if (!artist) continue;
      const key = `${artist.provider}/${artist.item_id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      ranked.push(artist);
      if (ranked.length >= max) break;
    }
  }
  return ranked;
}

export interface CatalogSource {
  itemId: string;
  provider: string;
}

/**
 * Where to ask for an artist's releases: the catalog the artist is mapped to,
 * or nothing. There is deliberately no fallback to the library item, because
 * the server would then ask every provider the artist is mapped to (Spotify
 * included) for the discography.
 */
export function catalogSource(
  artist: Artist | ItemMapping,
  isCatalog: (providerInstance: string) => boolean,
): CatalogSource | undefined {
  const mappings =
    "provider_mappings" in artist ? (artist.provider_mappings ?? []) : [];
  const mapped = mappings.find(
    (mapping) => mapping.available && isCatalog(mapping.provider_instance),
  );
  return mapped
    ? { itemId: mapped.item_id, provider: mapped.provider_instance }
    : undefined;
}

/** An artist name compared loosely: case, accents, "the" and punctuation aside. */
export function artistNameKey(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/^the\s+/, "")
    .replace(/[^\p{L}\p{N}]+/gu, "");
}

/** The search result that is the same artist as `name`, if any. */
export function matchArtistByName<T extends { name: string }>(
  name: string,
  candidates: T[],
): T | undefined {
  const key = artistNameKey(name);
  if (!key) return undefined;
  return candidates.find((candidate) => artistNameKey(candidate.name) === key);
}

export function releaseTimestamp(album: Album): number | undefined {
  const date = album.metadata?.release_date;
  if (date) {
    const parsed = Date.parse(date);
    if (!Number.isNaN(parsed)) return parsed;
  }
  if (album.year) return Date.UTC(album.year, YEAR_ONLY_MONTH, 1);
  return undefined;
}

const normalise = (text: string) =>
  text
    .toLowerCase()
    .replace(
      /\s*[([].*?(deluxe|remaster|edition|version|expanded).*?[)\]]/g,
      "",
    )
    .replace(/\s+/g, " ")
    .trim();

const primaryArtistName = (album: Album) =>
  normalise(album.artists?.[0]?.name ?? "");

/**
 * The newest releases first, only those from about the last year, each
 * release once (the same title by the same artist from several sources or
 * as a deluxe edition counts once), at most `perArtist` per artist and
 * `limit` in all.
 */
export function selectNewReleases(
  albums: Album[],
  now: number,
  limit: number,
  windowDays = NEW_RELEASE_WINDOW_DAYS,
  perArtist = MAX_RELEASES_PER_ARTIST,
): Album[] {
  const oldest = now - windowDays * DAY_MS;
  const newest = now + FUTURE_GRACE_DAYS * DAY_MS;
  const dated = albums
    .map((album) => ({ album, at: releaseTimestamp(album) }))
    .filter(
      (entry): entry is { album: Album; at: number } =>
        entry.at !== undefined && entry.at >= oldest && entry.at <= newest,
    )
    .sort((a, b) => b.at - a.at);
  const seen = new Set<string>();
  const perArtistCount = new Map<string, number>();
  const result: Album[] = [];
  for (const { album } of dated) {
    const artist = primaryArtistName(album);
    const count = perArtistCount.get(artist) ?? 0;
    if (count >= perArtist) continue;
    const keys = [
      album.uri,
      `${primaryArtistName(album)}::${normalise(album.name)}`,
    ];
    if (keys.some((key) => seen.has(key))) continue;
    keys.forEach((key) => seen.add(key));
    perArtistCount.set(artist, count + 1);
    result.push(album);
    if (result.length >= limit) break;
  }
  return result;
}

/** Runs `task` over `items` with at most `concurrency` calls in flight. */
export async function mapLimited<T, R>(
  items: T[],
  concurrency: number,
  task: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = [];
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await task(items[index]);
    }
  };
  await Promise.all(
    Array.from({ length: Math.min(concurrency, items.length) }, worker),
  );
  return results;
}
