import type { RowsConfig } from "@/helpers/rowsConfig";

/** Home rows the Spotify layout adds next to the server's rows. */
export const NEW_RELEASES_ROW_ID = "spotify:new_releases";
export const YOUR_PLAYLISTS_ROW_ID = "spotify:your_playlists";
export const SPOTIFY_ROW_IDS = [NEW_RELEASES_ROW_ID, YOUR_PLAYLISTS_ROW_ID];

export const isSpotifyRowId = (id: string) => SPOTIFY_ROW_IDS.includes(id);

// ids of the upstream rows rendered by the frontend itself
const PLAYERS = "players";
const STATISTICS = "statistics";
const GENRES = "genres";

/**
 * Spotify's Home order. An entry matches a row id exactly, or by its end
 * when it starts with "*" (provider rows carry their instance id, e.g.
 * "ytmusic--abc://folder/ytmusic--abc_mixed_for_you").
 */
export const SPOTIFY_ORDER = [
  NEW_RELEASES_ROW_ID,
  "library://folder/recently_played",
  "*_mixed_for_you",
  YOUR_PLAYLISTS_ROW_ID,
  "library://folder/recent_artists",
  "library://folder/recently_added_albums",
  "library://folder/favorite_radio",
  "library://folder/most_played_tracks",
  "*_Forgotten favorites",
];
/** Pinned to the end, in this order, after every other row. */
export const SPOTIFY_TAIL = [PLAYERS, STATISTICS, GENRES];

const matches = (pattern: string, id: string) =>
  pattern.startsWith("*") ? id.endsWith(pattern.slice(1)) : id === pattern;

const orderIndex = (id: string) =>
  SPOTIFY_ORDER.findIndex((pattern) => matches(pattern, id));

/**
 * The available rows in Spotify's order: the listed rows first, then every
 * other row in its existing order, then players, statistics and genres.
 */
export function spotifyOrder(ids: string[]): string[] {
  const listed = ids
    .filter((id) => orderIndex(id) >= 0)
    .sort((a, b) => orderIndex(a) - orderIndex(b));
  const tail = SPOTIFY_TAIL.filter((id) => ids.includes(id));
  const rest = ids.filter(
    (id) => orderIndex(id) < 0 && !SPOTIFY_TAIL.includes(id),
  );
  return [...listed, ...rest, ...tail];
}

/**
 * Upstream's default row ids with the Spotify rows added, in Spotify's
 * order. New releases is first, so a saved order that does not know it yet
 * gets it at the top (a new row lands right after its default predecessor,
 * and the first row has none).
 */
export function withSpotifyRows(ids: string[]): string[] {
  return spotifyOrder([...SPOTIFY_ROW_IDS, ...ids]);
}

/**
 * The saved configuration rewritten to Spotify's order, with the rows of
 * SPOTIFY_ORDER switched on (players, statistics and genres keep their
 * visibility). Rows that are unavailable right now keep their
 * saved state and follow at the end.
 */
export function spotifyOrderConfig(
  cfg: RowsConfig,
  availableIds: string[],
): RowsConfig {
  const order = spotifyOrder(availableIds);
  const named = new Set(order.filter((id) => orderIndex(id) >= 0));
  const unavailable = (cfg.order ?? []).filter((id) => !order.includes(id));
  return {
    hidden: (cfg.hidden ?? []).filter((id) => !named.has(id)),
    shown: [...new Set([...(cfg.shown ?? []), ...named])],
    order: [...order, ...unavailable],
  };
}

/** i18n key of a Spotify row's title. */
export const spotifyRowTitleKey = (id: string) =>
  id === NEW_RELEASES_ROW_ID
    ? "spotify.new_releases"
    : "spotify.your_playlists";
