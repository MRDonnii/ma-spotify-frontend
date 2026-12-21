// Playing and opening the family's music. It plays in the room chosen now, as the member it
// belongs to, so their own account streams and their history is kept. An item opens on its own
// page when the signed-in user can see it, else as a list read as the member.
// Claude AI, 2026-12-21.
import { detailRoute } from "@/helpers/author_narrator";
import { MediaType, QueueOption } from "@/plugins/api/interfaces";
import { $t } from "@/plugins/i18n";
import router from "@/plugins/router";
import { store } from "@/plugins/store";
import { toast } from "vue-sonner";
import { playFor } from "../bedtime/run";
import { playAs } from "../bedtime/playas";
import { canPlayAsOthers } from "../bedtime/usePlayAs";
import { asMember, parentCanSee, TRACK_LIMIT } from "./api";
import { isLiked, type FamilyItem } from "./items";

export interface PlayOptions {
  shuffle?: boolean;
  /** the track or episode to start at */
  startItem?: string;
  /** liked songs from this place in the list */
  from?: number;
}

const message = (err: unknown) => (err as Error)?.message ?? String(err);

async function likedUris(member: string): Promise<string[]> {
  const tracks = await asMember<{ uri: string }[]>(
    "music/tracks/library_items",
    { favorite: true, limit: TRACK_LIMIT, offset: 0 },
    member,
  );
  return tracks.map((t) => t.uri).filter(Boolean);
}

/** Plays the item as `member` in the room chosen now; tells the user how it went. */
export async function playItem(
  item: Pick<FamilyItem, "key" | "uri" | "name" | "mediaType">,
  member: string,
  memberName: string,
  o: PlayOptions = {},
): Promise<boolean> {
  const player = store.activePlayer;
  if (!player) {
    toast.error($t("equalizer.house.family.no_room"));
    return false;
  }
  const self = store.currentUser?.user_id ?? null;
  const as = playAs(member, self, canPlayAsOthers());
  if (as.blocked) {
    toast.error($t("equalizer.house.family.no_scope"));
    return false;
  }
  try {
    let media: string | string[] = item.uri;
    const extra: { shuffle?: boolean; start_item?: string } = {
      shuffle: !!o.shuffle,
    };
    if (isLiked(item)) {
      media = (await likedUris(member)).slice(o.from ?? 0);
      if (!media.length) throw new Error($t("equalizer.house.family.empty"));
    } else if (o.startItem) {
      if (item.mediaType === MediaType.PODCAST) media = o.startItem;
      else extra.start_item = o.startItem;
    }
    await playFor(player.player_id, media, QueueOption.REPLACE, as.user, extra);
    toast.success(
      $t("equalizer.house.family.playing", [
        item.name,
        memberName,
        player.name,
      ]),
    );
    return true;
  } catch (err) {
    toast.error($t("equalizer.house.family.play_failed", [message(err)]));
    return false;
  }
}

/** The read-only list of an item, read as the member, on the family page. */
export const listRoute = (
  item: Pick<FamilyItem, "key" | "uri">,
  member: string,
) => ({
  name: "house",
  params: { section: "family" },
  query: { member, open: isLiked(item) ? "liked" : item.uri },
});

/** Opens the item: its own page when the signed-in user can see it, else the list read as the
 *  member. */
export async function openItem(
  item: Pick<FamilyItem, "key" | "uri" | "mediaType">,
  member: string,
) {
  const visible = isLiked(item)
    ? null
    : await parentCanSee(item.uri, item.mediaType);
  await router.push(visible ? detailRoute(visible) : listRoute(item, member));
}
