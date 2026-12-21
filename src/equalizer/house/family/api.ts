// The family's music, the part that asks Music Assistant. Everything about a member is read as
// that member (the argument `user`, which needs the scope users.impersonate), so the playlists
// on their own accounts, private to them, and their own likes are seen. Who the members are by
// default comes from the users and the music accounts, which an administrator can read.
// Claude AI, 2026-12-21.
import { api } from "@/plugins/api";
import {
  MediaType,
  type MediaItemType,
  type Playlist,
  type ProviderConfig,
  type Track,
  type User,
} from "@/plugins/api/interfaces";
import type { BedtimeEntry, MemberListing } from "./items";
import { uriParts } from "./items";

/** How many of each kind are read for a member; the row shows fewer. */
export const LIST_LIMIT = 100;
/** How many tracks a read-only list, or liked songs played, holds at most. */
export const TRACK_LIMIT = 500;

const QUIET = { suppressGlobalError: true } as const;

/** A command read as `user`. */
export const asMember = <T>(
  command: string,
  args: Record<string, unknown>,
  user: string,
) => api.sendCommand<T>(command, { ...args, user }, QUIET);

const favourites = (kind: string, user: string, lost: string[]) =>
  asMember<MediaItemType[]>(
    `music/${kind}/library_items`,
    { favorite: true, limit: LIST_LIMIT, offset: 0 },
    user,
  ).catch(() => {
    lost.push(kind);
    return [] as MediaItemType[];
  });

/** What Music Assistant lists for the member. Throws when even their playlists cannot be read
 *  (no right to play as them, or the user is gone). */
export async function listFor(
  user: string,
  bedtime: Omit<BedtimeEntry, "item">[],
): Promise<MemberListing> {
  const lost: string[] = [];
  const [playlists, albums, podcasts, audiobooks, liked, chosen] =
    await Promise.all([
      asMember<Playlist[]>(
        "music/playlists/library_items",
        { limit: TRACK_LIMIT, offset: 0 },
        user,
      ),
      favourites("albums", user, lost),
      favourites("podcasts", user, lost),
      favourites("audiobooks", user, lost),
      asMember<Track[]>(
        "music/tracks/library_items",
        { favorite: true, limit: 1, offset: 0 },
        user,
      ).catch(() => {
        lost.push("tracks");
        return [] as Track[];
      }),
      Promise.all(
        bedtime.map((b) =>
          asMember<MediaItemType>("music/item_by_uri", { uri: b.uri }, user)
            .then((item) => ({ ...b, item }))
            .catch(() => ({ ...b, item: null })),
        ),
      ),
    ]);
  return {
    playlists,
    albums,
    podcasts,
    audiobooks,
    likedCount: liked.length,
    bedtime: chosen,
    incomplete: lost,
  };
}

/** The users and music accounts, where the signed-in user may read them (null where not). */
export interface Directory {
  users: User[] | null;
  configs: ProviderConfig[] | null;
}

export async function readDirectory(canReadUsers: boolean): Promise<Directory> {
  const [users, configs] = await Promise.all([
    canReadUsers ? api.getAllUsers().catch(() => null) : null,
    api.getProviderConfigs().catch(() => null),
  ]);
  return { users, configs };
}

/** The music accounts each user owns, by instance id; null when the accounts are not known. */
export function ownedAccounts(
  configs: ProviderConfig[] | null,
): Map<string, Set<string>> | null {
  if (!configs) return null;
  const out = new Map<string, Set<string>>();
  for (const c of configs) {
    const owner = c.access?.owner;
    if (!owner) continue;
    if (!out.has(owner)) out.set(owner, new Set());
    out.get(owner)!.add(c.instance_id);
  }
  return out;
}

/** One line of a read-only list. */
export interface ListEntry {
  uri: string;
  name: string;
  artist: string;
  duration: number;
}

/** The fields of a track or episode a list line needs. */
interface Row {
  uri?: string;
  name?: string;
  duration?: number;
  artists?: { name: string }[];
  podcast?: { name: string } | null;
}

const artistOf = (t: Row) =>
  t.artists?.map((a) => a.name).join(", ") ?? t.podcast?.name ?? "";

const COMMANDS: Partial<Record<MediaType, string>> = {
  [MediaType.PLAYLIST]: "music/playlists/playlist_tracks",
  [MediaType.ALBUM]: "music/albums/album_tracks",
  [MediaType.PODCAST]: "music/podcasts/podcast_episodes",
};

/** The tracks (or episodes) of an item, or the member's liked songs with `uri` null, read as the
 *  member. Empty for what has no list here, such as an audiobook. */
export async function tracksFor(
  uri: string | null,
  mediaType: MediaType,
  user: string,
): Promise<ListEntry[]> {
  let rows: Row[] = [];
  if (!uri) {
    rows = await asMember<Row[]>(
      "music/tracks/library_items",
      { favorite: true, limit: TRACK_LIMIT, offset: 0 },
      user,
    );
  } else {
    const parts = uriParts(uri);
    const command = COMMANDS[mediaType];
    if (!parts || !command) return [];
    rows = await asMember<Row[]>(
      command,
      {
        item_id: parts.itemId,
        provider_instance_id_or_domain: parts.provider,
        limit: TRACK_LIMIT,
        offset: 0,
      },
      user,
    );
  }
  return rows
    .filter((t) => !!t.uri)
    .map((t) => ({
      uri: t.uri!,
      name: t.name ?? "",
      artist: artistOf(t),
      duration: t.duration ?? 0,
    }));
}

/** Whether the signed-in user can open the item's own page: Music Assistant gives it to them. */
export async function parentCanSee(
  uri: string,
  mediaType: MediaType,
): Promise<MediaItemType | null> {
  const parts = uriParts(uri);
  if (!parts) return null;
  return api
    .sendCommand<MediaItemType>(
      "music/item",
      {
        media_type: mediaType,
        item_id: parts.itemId,
        provider_instance_id_or_domain: parts.provider,
      },
      QUIET,
    )
    .catch(() => null);
}
