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
import { ref, watch } from "vue";
import {
  catalogSource,
  mapLimited,
  matchArtistByName,
  rankArtists,
  selectNewReleases,
} from "./newReleases";
import { installSpotifyPlayback, markNewReleases } from "./playFromSpotify";

/**
 * The catalog asked for releases. Only YouTube Music: Spotify's Web API quota
 * is small, and asking it for 30 discographies per device locked the Spotify
 * client IDs for 24 hours (2026-11-21), which made every playback start slow
 * because the server then waits for Spotify's rate limit. Without a YouTube
 * Music provider the row stays empty.
 */
const CATALOG_DOMAIN = "ytmusic";
/** Artists asked for their releases; each costs one or two catalog calls. */
const MAX_ARTISTS = 30;
/** Calls in flight at once, so Home and the catalog stay responsive. */
const CONCURRENCY = 2;
/** A call slower than this means the catalog is struggling: stop asking. */
const SLOW_CALL_MS = 15_000;
/** Search results compared with an artist's name. */
const SEARCH_LIMIT = 5;
/** Releases kept: the row shows the first ROW_LIMIT, "Vis alle" all of them. */
export const NEW_RELEASES_LIMIT = 50;
export const NEW_RELEASES_ROW_LIMIT = 20;
/** A result is reused for this long before it is rebuilt. */
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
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
// pressing play on a new release plays its Spotify version (one search, at that moment)
installSpotifyPlayback();
watch(releases, (albums) => markNewReleases(albums));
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

/** The YouTube Music provider instance, when one is set up and can list albums. */
function catalogInstance(): string | undefined {
  return Object.values(api.providers).find(
    (provider) =>
      provider.domain === CATALOG_DOMAIN &&
      provider.available !== false &&
      provider.supported_features.includes(ProviderFeature.ARTIST_ALBUMS),
  )?.instance_id;
}

/**
 * The artist in the catalog. A library artist mapped to it is used as is; any
 * other artist is looked up by name in the catalog only. Artists are never
 * fetched from their own provider, which could be Spotify.
 */
async function catalogArtist(
  artist: Artist | ItemMapping,
  instance: string,
): Promise<{ itemId: string; provider: string } | undefined> {
  let full: Artist | ItemMapping = artist;
  if (!("provider_mappings" in artist) && artist.provider === "library") {
    full = await api
      .getArtist(artist.item_id, "library", { suppressGlobalError: true })
      .catch(() => artist);
  }
  const mapped = catalogSource(full, (id) => id === instance);
  if (mapped) return mapped;
  const results = await api
    .search(artist.name, [MediaType.ARTIST], SEARCH_LIMIT, [instance])
    .catch(() => undefined);
  const found = matchArtistByName(
    artist.name,
    (results?.artists ?? []).filter((item) => item.provider === instance),
  );
  return found ? { itemId: found.item_id, provider: instance } : undefined;
}

/**
 * Asks every candidate artist's catalog entry for its releases. The selection
 * is published after every artist (`onProgress`) instead of only at the end,
 * and the build stops early when the catalog answers slowly.
 */
async function build(
  onProgress: (albums: Album[]) => void,
): Promise<{ albums: Album[]; complete: boolean }> {
  const instance = catalogInstance();
  if (!instance) return { albums: [], complete: false };
  const artists = await candidateArtists();
  if (!artists.length) return { albums: [], complete: false };
  const found: Album[] = [];
  let struggling = false;
  let failedCalls = 0;
  const select = () => selectNewReleases(found, Date.now(), NEW_RELEASES_LIMIT);
  const timed = async <T>(call: Promise<T>): Promise<T> => {
    const started = Date.now();
    try {
      return await call;
    } finally {
      if (Date.now() - started > SLOW_CALL_MS) struggling = true;
    }
  };
  await mapLimited(artists, CONCURRENCY, async (artist) => {
    if (struggling) return;
    const source = await timed(catalogArtist(artist, instance));
    if (!source || struggling) return;
    const albums = await timed(
      api.getArtistAlbums(
        source.itemId,
        source.provider,
        undefined,
        undefined,
        0,
      ),
    ).catch(() => {
      failedCalls++;
      return [] as Album[];
    });
    found.push(...albums);
    onProgress(select());
  });
  return { albums: select(), complete: !struggling && failedCalls === 0 };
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
      if (!cached && albums.length) releases.value = albums;
    };
    inFlight = build(progress)
      .then(({ albums, complete }) => {
        if (albums.length > 0) {
          releases.value = albums;
          writeCache(albums);
        } else if (!cached?.albums.length && complete) {
          releases.value = [];
        }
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
