import { AlbumType, type Album } from "@/plugins/api/interfaces";

const DAY_MS = 86_400_000;
/** A release this young gets the "Ny" tag, like Spotify's. */
export const FRESH_DAYS = 14;

const TYPE_KEYS: Partial<Record<AlbumType, string>> = {
  [AlbumType.SINGLE]: "album_type.single",
  [AlbumType.EP]: "album_type.ep",
  [AlbumType.COMPILATION]: "album_type.compilation",
  [AlbumType.LIVE]: "album_type.live",
  [AlbumType.SOUNDTRACK]: "album_type.soundtrack",
};

/** i18n key of a release's kind: Single, EP, ... and Album for the rest. */
export const releaseTypeKey = (album: Album) =>
  TYPE_KEYS[album.album_type] ?? "album_type.album";

/** Whether a release is recent enough for the "Ny" tag. */
export function isFreshRelease(at: number | undefined, now: number) {
  return at !== undefined && now - at < FRESH_DAYS * DAY_MS;
}
