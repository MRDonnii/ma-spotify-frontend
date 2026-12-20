// What a room plays and who started it, read live from Music Assistant's players and queues.
// Claude AI, 2026-12-20.
import { getImageThumbForItem, getMediaImageUrl } from "@/helpers/utils";
import { resolvePlayerQueue } from "@/plugins/api/helpers";
import type { Player, QueueItem } from "@/plugins/api/interfaces";

export interface NowPlaying {
  title: string;
  artist: string;
  image: string;
}

/** Title, artist and image of what the player has loaded; null when nothing is. */
export function nowPlaying(player: Player): NowPlaying | null {
  const media = player.current_media;
  const item = resolvePlayerQueue(player)?.current_item ?? undefined;
  const title = media?.title || item?.name || "";
  if (!title) return null;
  return {
    title,
    artist: media?.artist || "",
    image:
      getMediaImageUrl(media?.image_url) || getImageThumbForItem(item) || "",
  };
}

/** The user the loaded queue item is noted for, playing or paused; null when none is. */
export function startedBy(player: Player): string | null {
  const item = resolvePlayerQueue(player)?.current_item as
    (QueueItem & { userid?: string | null }) | null | undefined;
  return item?.userid ?? null;
}
