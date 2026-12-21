// "Something new each night", the part that asks Music Assistant: the tracks of the playlist or
// album, or the podcast's episodes with what the user heard to the end, read for the user it
// plays as (their own account, their own progress), and tonight's start chosen from them.
// Claude AI, 2026-12-21.
import { api } from "@/plugins/api";
import {
  MediaType,
  type PodcastEpisode,
  type Track,
} from "@/plugins/api/interfaces";
import type { BedtimeChoice } from "./data";
import {
  episodeCandidates,
  pickNew,
  storyStarts,
  wrapAround,
  type ListItem,
} from "./nightly";

const PAGE = 500;
const MAX_ITEMS = 2000;

export interface NewStart {
  /** the track or episode to start with, null when there is nothing to choose from */
  start: string | null;
  /** the tracks from the top of the list to add after its end */
  wrap: string[];
}

/** The provider and id of a media uri, such as library://playlist/12. */
export function partsOf(uri: string) {
  const m = /^([^:]+):\/\/[^/]+\/(.+)$/.exec(uri);
  return m ? { provider: m[1], itemId: m[2] } : null;
}

async function pages<T>(
  command: string,
  args: Record<string, unknown>,
): Promise<T[]> {
  const out: T[] = [];
  for (let offset = 0; offset < MAX_ITEMS; offset += PAGE) {
    const page = await api.sendCommand<T[]>(
      command,
      { ...args, limit: PAGE, offset },
      { suppressGlobalError: true },
    );
    out.push(...page);
    if (page.length < PAGE) break;
  }
  return out;
}

const COMMANDS: Partial<Record<MediaType, string>> = {
  [MediaType.PLAYLIST]: "music/playlists/playlist_tracks",
  [MediaType.ALBUM]: "music/albums/album_tracks",
  [MediaType.PODCAST]: "music/podcasts/podcast_episodes",
};

/** Tonight's start of a "something new each night" choice, for `user` (null: the signed-in
 *  user). Throws when Music Assistant could not list it. */
export async function chooseNew(
  choice: BedtimeChoice,
  user: string | null,
  night: string,
): Promise<NewStart> {
  const parts = partsOf(choice.uri);
  const command = COMMANDS[choice.mediaType];
  if (!parts || !command) return { start: null, wrap: [] };
  const args = {
    item_id: parts.itemId,
    provider_instance_id_or_domain: parts.provider,
    ...(user ? { user } : {}),
  };
  if (choice.mediaType === MediaType.PODCAST) {
    const episodes = await pages<PodcastEpisode>(command, args);
    const start = pickNew(episodeCandidates(episodes), choice.started, night);
    return { start, wrap: [] };
  }
  // a track no account can play any more is left out, as Music Assistant leaves it out
  const tracks = (await pages<Track>(command, args)).filter(
    (t) =>
      !!t.uri &&
      (!t.provider_mappings?.length ||
        t.provider_mappings.some((m) => m.available)),
  );
  const items: ListItem[] = tracks.map((t) => ({ key: t.uri, name: t.name }));
  const start = pickNew(storyStarts(items), choice.started, night);
  const keys = items.map((x) => x.key);
  return { start, wrap: start ? wrapAround(keys, start) : [] };
}
