// "Get started" on the bedtime page: reads the library's playlists, podcasts and audiobooks and
// the users, proposes a setup for each child's room that has none yet, and makes the chosen
// ones in one go. Claude AI, 2026-12-21.
import { api } from "@/plugins/api";
import { MediaType, type MediaItem } from "@/plugins/api/interfaces";
import { $t } from "@/plugins/i18n";
import { ref } from "vue";
import { toast } from "vue-sonner";
import { sourcesOf } from "./access";
import { withPerson, type Bedtime } from "./data";
import { sceneCandidates } from "../scenes/run";
import {
  bedtimeScore,
  childRooms,
  propose,
  setupFrom,
  type Candidate,
  type Proposal,
} from "./start";
import { bedtimeStore } from "./store";
import { useChoiceAccess } from "./useChoiceAccess";
import { usePlayAsUsers } from "./usePlayAs";

const PLAYLISTS = 500;
const OTHERS = 200;

const candidatesOf = (items: MediaItem[], mediaType: MediaType): Candidate[] =>
  items.map((x) => ({
    uri: x.uri,
    name: x.name,
    mediaType,
    sources: sourcesOf(x.provider_mappings ?? []),
    score: bedtimeScore(x.name),
  }));

export function useBedtimeStart() {
  const loading = ref(false);
  const saving = ref(false);
  const proposals = ref<Proposal[]>([]);
  /** the rooms to make a setup for */
  const included = ref<string[]>([]);
  const { users, nameOf, ready } = usePlayAsUsers();
  const { accessFor } = useChoiceAccess();

  async function load() {
    loading.value = true;
    try {
      await ready();
      const [playlists, podcasts, books] = await Promise.all([
        api.getLibraryPlaylists(undefined, undefined, PLAYLISTS),
        api.getLibraryPodcasts(undefined, undefined, OTHERS),
        api.getLibraryAudiobooks(undefined, undefined, OTHERS),
      ]);
      const candidates = [
        ...candidatesOf(playlists, MediaType.PLAYLIST),
        ...candidatesOf(podcasts, MediaType.PODCAST),
        ...candidatesOf(books, MediaType.AUDIOBOOK),
      ];
      const state = bedtimeStore.state.value;
      const taken = new Set(state.setups.flatMap((s) => s.rooms));
      const rooms = sceneCandidates(api.players)
        .filter((p) => !taken.has(p.player_id))
        .map((p) => ({ id: p.player_id, name: p.name }));
      proposals.value = childRooms(rooms, users.value, state.people).map(
        ({ room, user }) =>
          propose(room, user, candidates, (c) => accessFor(user, c, c.sources)),
      );
      included.value = proposals.value
        .filter((p) => p.picked.length)
        .map((p) => p.room.id);
    } catch (err) {
      toast.error(
        $t("equalizer.house.bedtime.start_failed", [
          (err as Error)?.message ?? String(err),
        ]),
      );
    } finally {
      loading.value = false;
    }
  }

  function toggle(p: Proposal, uri: string, max: number) {
    const at = p.picked.indexOf(uri);
    if (at >= 0) p.picked.splice(at, 1);
    else if (p.picked.length < max) p.picked.push(uri);
  }

  /** Makes the setups of the included rooms; true when they were saved. */
  async function create(): Promise<boolean> {
    const chosen = proposals.value.filter(
      (p) => included.value.includes(p.room.id) && p.picked.length,
    );
    if (!chosen.length) return false;
    const made: Bedtime[] = chosen.map((p) =>
      setupFrom(p, nameOf(p.user) ?? p.room.name),
    );
    saving.value = true;
    try {
      const ok = await bedtimeStore.update((s) => ({
        ...s,
        setups: [...s.setups, ...made],
        people: chosen.reduce(
          (people, p) => withPerson(people, { room: p.room.id, user: p.user }),
          s.people,
        ),
      }));
      if (ok)
        toast.success(
          $t("equalizer.house.bedtime.start_made", [
            made.map((b) => b.name).join(", "),
          ]),
        );
      return ok;
    } finally {
      saving.value = false;
    }
  }

  return { loading, saving, proposals, included, load, toggle, create };
}
