// Spotify layout (Claude AI, 2026-11-22): the new releases row lists YouTube Music albums, but
// pressing play should play them from Spotify. At the moment of playing - never before - ONE
// album search on the user's Spotify finds the same album; when it is not there, the YouTube
// Music album plays. Only the albums of the new releases row are swapped.
import { api } from "@/plugins/api";
import {
  MediaType,
  type Album,
  type MediaItemTypeOrItemMapping,
} from "@/plugins/api/interfaces";
import { store } from "@/plugins/store";
import { artistNameKey } from "./newReleases";

const SPOTIFY_DOMAIN = "spotify";
const SEARCH_LIMIT = 5;

type PlayMedia =
  MediaItemTypeOrItemMapping | MediaItemTypeOrItemMapping[] | string | string[];

/** The new releases by uri: only these are looked up on Spotify. */
const releasesByUri = new Map<string, Album>();

export function markNewReleases(albums: Album[]): void {
  releasesByUri.clear();
  for (const album of albums) releasesByUri.set(album.uri, album);
}

/** The user's own Spotify: an available Spotify instance the user may use. */
export function spotifyInstance(): string | undefined {
  const allowed = store.currentUser?.provider_filter ?? [];
  const instances = Object.values(api.providers).filter(
    (p) => p.domain === SPOTIFY_DOMAIN && p.available,
  );
  const own = instances.find((p) => allowed.includes(p.instance_id));
  return (own ?? (allowed.length ? undefined : instances[0]))?.instance_id;
}

/** An album title compared loosely: editions, "- Single"/"- EP" and punctuation aside. */
export function albumNameKey(name: string): string {
  return artistNameKey(
    name
      .replace(
        /\s*[([][^)\]]*(deluxe|remaster|edition|version|expanded|bonus)[^)\]]*[)\]]/gi,
        "",
      )
      .replace(/\s+-\s+(single|ep)$/i, ""),
  );
}

/** The search result that is the same release: same title, and an artist in common. */
export function matchAlbum(
  release: Album,
  candidates: Album[],
): Album | undefined {
  const title = albumNameKey(release.name);
  const artists = new Set(release.artists.map((a) => artistNameKey(a.name)));
  return candidates.find(
    (candidate) =>
      albumNameKey(candidate.name) === title &&
      candidate.artists.some((a) => artists.has(artistNameKey(a.name))),
  );
}

/** The Spotify version of a new release, or the release itself. One search, no retries. */
export async function spotifyVersion(release: Album): Promise<Album> {
  const instance = spotifyInstance();
  if (!instance) return release;
  try {
    const query = `${release.name} ${release.artists[0]?.name ?? ""}`.trim();
    const result = await api.search(query, [MediaType.ALBUM], SEARCH_LIMIT, [
      instance,
    ]);
    return matchAlbum(release, result.albums ?? []) ?? release;
  } catch {
    return release;
  }
}

/** For api.playMedia: a play request for one new release becomes its Spotify version. */
function resolvePlayMedia(media: PlayMedia): Promise<PlayMedia> | undefined {
  const single = Array.isArray(media)
    ? media.length === 1
      ? media[0]
      : null
    : media;
  if (!single) return undefined;
  const uri = typeof single === "string" ? single : single.uri;
  const release = releasesByUri.get(uri);
  if (!release || release.media_type !== MediaType.ALBUM) return undefined;
  return spotifyVersion(release);
}

let installed = false;
export function installSpotifyPlayback(): void {
  if (installed) return;
  installed = true;
  api.playMediaResolver = resolvePlayMedia;
}
