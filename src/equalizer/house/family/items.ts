// What belongs to a member, from what Music Assistant lists for them (read as that member): their
// own playlists (on their own accounts, or Music Assistant playlists they own or like), the
// home's bedtime playlists they can see, their liked songs as one item, the albums, podcasts
// and audiobooks they like, and the bedtime choices the family made for them. The members'
// lists are put together with each item once, noting everyone it belongs to. Pure, so it is
// tested without a server. Claude AI, 2026-12-21.
import {
  MediaType,
  type MediaItemType,
  type Playlist,
} from "@/plugins/api/interfaces";

/** Why an item is shown, which also orders the row: bedtime first, liked songs, playlists,
 *  then the rest the member likes. */
export type Reason = "bedtime" | "liked" | "own" | "favourite";
const RANK: Record<Reason, number> = {
  bedtime: 0,
  liked: 1,
  own: 2,
  favourite: 3,
};

export interface FamilyItem {
  /** the uri, or liked:<user> for a member's liked songs */
  key: string;
  /** what is played; empty for liked songs, which play as a list of tracks */
  uri: string;
  name: string;
  mediaType: MediaType;
  /** the item as listed for the member, for its cover; null when not read */
  item: MediaItemType | null;
  /** the members it belongs to, in the members' order */
  owners: string[];
  reason: Reason;
}

/** A bedtime choice made for the member (bedtime setups that play as them). */
export interface BedtimeEntry {
  uri: string;
  name: string;
  mediaType: MediaType;
  item: MediaItemType | null;
}

/** What Music Assistant lists for one member. */
export interface MemberListing {
  playlists: Playlist[];
  albums: MediaItemType[];
  podcasts: MediaItemType[];
  audiobooks: MediaItemType[];
  /** how many liked songs there are, at least (only a few are read for the row) */
  likedCount: number;
  bedtime: BedtimeEntry[];
  /** the kinds that could not be read (the rest is shown), so a gap is not taken for empty */
  incomplete?: string[];
}

export const LIKED_PREFIX = "liked:";
export const likedKey = (user: string) => `${LIKED_PREFIX}${user}`;
export const isLiked = (item: Pick<FamilyItem, "key">) =>
  item.key.startsWith(LIKED_PREFIX);

const BUILTIN = "builtin";
const onSource = (
  p: Playlist,
  test: (instance: string, domain: string) => boolean,
) =>
  (p.provider_mappings ?? []).some((m) =>
    test(m.provider_instance, m.provider_domain),
  );

/** A playlist of the member's own: a Music Assistant playlist they own, one they like, or one
 *  on a music account of theirs. With the accounts unknown (null), any playlist they see that
 *  is not a Music Assistant playlist of the home or of someone else. */
export function isOwnPlaylist(
  p: Playlist,
  member: string,
  owned: Set<string> | null,
): boolean {
  if (p.access?.owner === member) return true;
  if (p.favorite) return true;
  if (p.access?.owner) return false;
  if (owned) return onSource(p, (instance) => owned.has(instance));
  return !onSource(p, (_i, domain) => domain === BUILTIN);
}

/** A Music Assistant playlist of the home the member can see whose name sounds like bedtime. */
export const isBedtimeList = (
  p: Playlist,
  soundsLikeBedtime: (name: string) => boolean,
) =>
  onSource(p, (_i, domain) => domain === BUILTIN) && soundsLikeBedtime(p.name);

const entry = (
  item: MediaItemType,
  member: string,
  reason: Reason,
): FamilyItem => ({
  key: item.uri,
  uri: item.uri,
  name: item.name,
  mediaType: item.media_type,
  item,
  owners: [member],
  reason,
});

/** One member's items, before they are put together with the others'. */
export function memberItems(
  listing: MemberListing,
  member: string,
  owned: Set<string> | null,
  soundsLikeBedtime: (name: string) => boolean,
  likedName: string,
): FamilyItem[] {
  const out: FamilyItem[] = listing.bedtime.map((b) => ({
    key: b.uri,
    uri: b.uri,
    name: b.item?.name ?? b.name,
    mediaType: b.mediaType,
    item: b.item,
    owners: [member],
    reason: "bedtime",
  }));
  for (const p of listing.playlists) {
    if (isBedtimeList(p, soundsLikeBedtime))
      out.push(entry(p, member, "bedtime"));
    else if (isOwnPlaylist(p, member, owned)) out.push(entry(p, member, "own"));
  }
  if (listing.likedCount > 0)
    out.push({
      key: likedKey(member),
      uri: "",
      name: likedName,
      mediaType: MediaType.PLAYLIST,
      item: null,
      owners: [member],
      reason: "liked",
    });
  for (const x of [
    ...listing.albums,
    ...listing.podcasts,
    ...listing.audiobooks,
  ])
    out.push(entry(x, member, "favourite"));
  return out.filter((x) => x.key === likedKey(member) || !!x.uri);
}

/** The members' items put together: each once, with everyone it belongs to (in the order of
 *  `members`) and its strongest reason, ordered by reason and then as listed. */
export function mergeItems(
  lists: FamilyItem[][],
  members: string[],
): FamilyItem[] {
  const byKey = new Map<string, FamilyItem>();
  for (const list of lists)
    for (const x of list) {
      const had = byKey.get(x.key);
      if (!had) {
        byKey.set(x.key, { ...x, owners: [...x.owners] });
        continue;
      }
      for (const o of x.owners) if (!had.owners.includes(o)) had.owners.push(o);
      if (RANK[x.reason] < RANK[had.reason]) had.reason = x.reason;
      had.item ??= x.item;
    }
  const place = (u: string) => {
    const i = members.indexOf(u);
    return i < 0 ? members.length : i;
  };
  const all = [...byKey.values()];
  for (const x of all) x.owners.sort((a, b) => place(a) - place(b));
  return all
    .map((x, i) => ({ x, i }))
    .sort((a, b) => RANK[a.x.reason] - RANK[b.x.reason] || a.i - b.i)
    .map(({ x }) => x);
}

/** The items of one member. */
export const itemsOf = (items: FamilyItem[], member: string) =>
  items.filter((x) => x.owners.includes(member));

/** Who an item plays as: the member asked for when it is theirs, else its first owner. */
export const playsAs = (item: FamilyItem, member?: string | null) =>
  member && item.owners.includes(member) ? member : item.owners[0];

/** The provider and id of a media uri, such as library://playlist/12. */
export function uriParts(uri: string) {
  const m = /^([^:]+):\/\/([^/]+)\/(.+)$/.exec(uri);
  return m ? { provider: m[1], type: m[2], itemId: m[3] } : null;
}
