import { api } from "@/plugins/api";
import {
  MediaType,
  ProviderFeature,
  SortDirection,
  SortField,
  type Album,
  type Artist,
  type ItemMapping,
  type MediaItemTypeOrItemMapping,
} from "@/plugins/api/interfaces";
import { store } from "@/plugins/store";
import { ref } from "vue";
import {
  catalogSource,
  mapLimited,
  rankArtists,
  selectNewReleases,
} from "./newReleases";

/** Artists asked for their releases; each one is a server call. */
const MAX_ARTISTS = 30;
/** Calls in flight at once, so Home stays responsive. */
const CONCURRENCY = 4;
/** Releases kept: the row shows the first ROW_LIMIT, "Vis alle" all of them. */
export const NEW_RELEASES_LIMIT = 50;
export const NEW_RELEASES_ROW_LIMIT = 20;
/** A result is reused for this long before it is rebuilt. */
const CACHE_TTL_MS = 12 * 60 * 60 * 1000;
const CACHE_PREFIX = "sp-new-releases";
const ARTISTS_PER_SOURCE = 30;
/** Server rows that name the artists the user listens to. */
const RECENT_ARTISTS_ROW = "recent_artists";
const MOST_PLAYED_TRACKS_ROW = "most_played_tracks";
const RECOMMENDATIONS_PROVIDER = "recommendations";

interface CachedReleases {
  at: number;
  albums: Album[];
}

const releases = ref<Album[]>([]);
const loading = ref(false);
let inFlight: Promise<void> | undefined;

function cacheKey(): string {
  const server = api.serverInfo.value?.server_id ?? "server";
  const user = store.currentUser?.user_id ?? "user";
  return `${CACHE_PREFIX}:${server}:${user}`;
}

function readCache(): CachedReleases | undefined {
  try {
    const raw = localStorage.getItem(cacheKey());
    if (!raw) return undefined;
    const cached = JSON.parse(raw) as CachedReleases;
    return Array.isArray(cached.albums) ? cached : undefined;
  } catch {
    return undefined;
  }
}

function writeCache(albums: Album[]) {
  try {
    localStorage.setItem(
      cacheKey(),
      JSON.stringify({ at: Date.now(), albums } satisfies CachedReleases),
    );
  } catch {
    // a full storage only costs the cache, the row still shows
  }
}

const isArtist = (
  item: MediaItemTypeOrItemMapping,
): item is Artist | ItemMapping => item.media_type === MediaType.ARTIST;

/** The artists named by a track's credits. */
const trackArtists = (item: MediaItemTypeOrItemMapping) =>
  "artists" in item && Array.isArray(item.artists) ? item.artists : [];

const rowItems = (itemId: string) =>
  api
    .getRecommendationItems(RECOMMENDATIONS_PROVIDER, itemId)
    .catch(() => [] as MediaItemTypeOrItemMapping[]);

async function candidateArtists(): Promise<(Artist | ItemMapping)[]> {
  const [recent, favourites, mostPlayed, topTracks] = await Promise.all([
    rowItems(RECENT_ARTISTS_ROW),
    api
      .getLibraryArtists(
        true,
        undefined,
        ARTISTS_PER_SOURCE,
        0,
        SortField.PLAY_COUNT,
        SortDirection.DESC,
      )
      .catch(() => [] as Artist[]),
    api
      .getLibraryArtists(
        undefined,
        undefined,
        ARTISTS_PER_SOURCE,
        0,
        SortField.PLAY_COUNT,
        SortDirection.DESC,
      )
      .catch(() => [] as Artist[]),
    rowItems(MOST_PLAYED_TRACKS_ROW),
  ]);
  return rankArtists<Artist | ItemMapping>(
    [
      recent.filter(isArtist),
      favourites,
      topTracks.flatMap(trackArtists),
      mostPlayed,
    ],
    MAX_ARTISTS,
  );
}

/** A slim artist (from a row) carries no mappings, so it is looked up once. */
async function withMappings(
  artist: Artist | ItemMapping,
): Promise<Artist | ItemMapping> {
  if ("provider_mappings" in artist) return artist;
  return api
    .getArtist(artist.item_id, artist.provider, { suppressGlobalError: true })
    .catch(() => artist);
}

const isStreamingCatalog = (instance: string) => {
  const provider = api.providers[instance];
  return (
    !!provider?.is_streaming_provider &&
    provider.supported_features.includes(ProviderFeature.ARTIST_ALBUMS)
  );
};

/**
 * Asks every candidate artist's catalog for its releases. A catalog the
 * provider has not cached yet can take tens of seconds, so the selection is
 * published after every artist (`onProgress`) instead of only at the end.
 */
async function build(onProgress: (albums: Album[]) => void): Promise<Album[]> {
  const artists = await candidateArtists();
  const found: Album[] = [];
  const select = () => selectNewReleases(found, Date.now(), NEW_RELEASES_LIMIT);
  await mapLimited(artists, CONCURRENCY, async (artist) => {
    const full = await withMappings(artist);
    const source = catalogSource(full, isStreamingCatalog);
    const albums = await api
      .getArtistAlbums(source.itemId, source.provider, undefined, undefined, 0)
      .catch(() => [] as Album[]);
    found.push(...albums);
    onProgress(select());
  });
  return select();
}

/**
 * The user's new releases, from the cache when it is fresh. Every component
 * shares one result, so the row and the "Vis alle" page cost one build.
 */
export function useNewReleases() {
  const load = async (force = false) => {
    const cached = readCache();
    if (cached) releases.value = cached.albums;
    if (!force && cached && Date.now() - cached.at < CACHE_TTL_MS) return;
    if (inFlight) return inFlight;
    loading.value = !cached;
    // a stale cache stays on screen until the fresh result is complete
    const progress = (albums: Album[]) => {
      if (!cached) releases.value = albums;
    };
    inFlight = build(progress)
      .then((albums) => {
        releases.value = albums;
        writeCache(albums);
      })
      .catch(() => {
        // keep whatever the cache had; the row hides itself when empty
      })
      .finally(() => {
        loading.value = false;
        inFlight = undefined;
      });
    return inFlight;
  };
  return { releases, loading, load };
}
