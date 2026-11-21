import type { RecommendationFolder } from "@/plugins/api/interfaces";

/**
 * The server sends its built-in Home rows ("Favorite Radio stations", "Most
 * Played Tracks", ...) with English names when it has no translation for the
 * user's language. These are the rows of its recommendations provider, keyed
 * by their translation_key, with the English text they arrive with so the row
 * is recognised also when the server strips the key.
 */
interface KnownRow {
  name: string;
  subtitle?: string;
}

export const KNOWN_RECOMMENDATION_ROWS: Record<string, KnownRow> = {
  in_progress_items: { name: "In progress" },
  recently_played: {
    name: "Recently played",
    subtitle: "Pick up where you left off",
  },
  recently_added_tracks: { name: "Recently added tracks" },
  recently_added_albums: { name: "Recently added albums" },
  most_played_albums: { name: "Most Played Albums" },
  latest_episodes: { name: "Latest podcast episodes" },
  episodes_recently_added: { name: "Newest Podcast Episodes" },
  random_artists: { name: "Random artists" },
  random_albums: { name: "Random albums" },
  recent_favorite_tracks: { name: "Recently favorited tracks" },
  favorite_playlists: { name: "Favorite playlists" },
  favorite_radio_stations: { name: "Favorite Radio stations" },
  recent_artists: { name: "Recent artists" },
  recent_tracks: { name: "Recent tracks" },
  recommended_tracks: { name: "Recommended tracks" },
  recommended_new_tracks: { name: "Recommended new tracks" },
  recommended_playlists: { name: "Recommended playlists" },
  inspired_by_recently_played: { name: "Inspired by recently played" },
  trending_podcasts: { name: "Trending Podcasts" },
  forgotten_tracks: {
    name: "Forgotten Tracks",
    subtitle: "Rediscover tracks you haven't heard in a while",
  },
  forgotten_albums: {
    name: "Forgotten Albums",
    subtitle: "Rediscover albums you haven't heard in a while",
  },
  forgotten_artists: {
    name: "Forgotten Artists",
    subtitle: "Rediscover artists you haven't heard in a while",
  },
  most_played_tracks: {
    name: "Most Played Tracks",
    subtitle: "Your all-time favorites",
  },
  // rows of the YouTube Music provider
  mixed_for_you: { name: "Mixed for you" },
  forgotten_favorites: { name: "Forgotten favorites" },
  from_your_library: { name: "From your library" },
  listen_together: { name: "Listen together" },
  never_played_tracks: {
    name: "Never / Rarely Played",
    subtitle: "Discover what you haven't explored yet",
  },
};

const normalise = (text: string) => text.trim().toLowerCase();

const KEY_BY_NAME = new Map(
  Object.entries(KNOWN_RECOMMENDATION_ROWS).map(([key, row]) => [
    normalise(row.name),
    key,
  ]),
);

/** The i18n key of a known row, from its translation_key or English name. */
export function recommendationRowKey(
  folder: Pick<RecommendationFolder, "name"> & {
    translation_key?: string | null;
  },
): string | undefined {
  const fromKey = folder.translation_key;
  if (fromKey && fromKey in KNOWN_RECOMMENDATION_ROWS) return fromKey;
  return KEY_BY_NAME.get(normalise(folder.name ?? ""));
}

/** Looks a message up; undefined when the active locale lacks it. */
export type Translate = (key: string) => string | undefined;

/**
 * Returns the folder with a localized name and subtitle when it is one of the
 * server's known rows and the text is still the English original. Anything a
 * server or provider already localized is left alone.
 */
export function localizeRecommendationFolder<
  T extends Pick<RecommendationFolder, "name" | "subtitle"> & {
    translation_key?: string | null;
  },
>(folder: T, translate: Translate): T {
  const key = recommendationRowKey(folder);
  if (!key) return folder;
  const known = KNOWN_RECOMMENDATION_ROWS[key];
  const stillEnglish = normalise(folder.name ?? "") === normalise(known.name);
  const name = stillEnglish
    ? (translate(`spotify.rec.${key}`) ?? folder.name)
    : folder.name;
  const subtitleEnglish =
    !!folder.subtitle &&
    !!known.subtitle &&
    normalise(folder.subtitle) === normalise(known.subtitle);
  const subtitle = subtitleEnglish
    ? (translate(`spotify.rec.${key}_subtitle`) ?? folder.subtitle)
    : folder.subtitle;
  if (name === folder.name && subtitle === folder.subtitle) return folder;
  return { ...folder, name, subtitle };
}
