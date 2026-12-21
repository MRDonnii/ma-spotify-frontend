import { api } from "@/plugins/api";
import type { Player } from "@/plugins/api/interfaces";
import { watch } from "vue";
import { hasSpeakerVolumes } from "./groupVolume";

interface Options {
  /** the players the list shows */
  players: () => Player[];
  /** whether the list is open */
  isOpen: () => boolean;
  /** cards that show each speaker's volume under the group slider */
  expandedVolumes: Set<string>;
  /** cards that show the group picker (its ticked speakers have a volume of their own) */
  expandedMembers: Set<string>;
}

/**
 * Spotify layout: in the speakers list, a group shows the volume of every
 * speaker without a tap on its chevron. A group gets its rows when the list
 * opens, when it is formed while the list is open, and again when its picker
 * closes (the picker shows the rows itself while it is open). The chevron
 * still folds them away.
 */
export function useExpandedGroupVolumes(options: Options) {
  const groupedIds = () =>
    options
      .players()
      .filter((player) => hasSpeakerVolumes(player, api.players))
      .map((player) => player.player_id);

  watch(
    () =>
      [options.isOpen(), groupedIds(), [...options.expandedMembers]] as const,
    ([open, grouped, members], previous) => {
      if (!open) return;
      const [wasOpen, wasGrouped, hadMembers] = previous ?? [false, [], []];
      for (const id of grouped) {
        if (options.expandedMembers.has(id)) continue;
        const formed = !wasOpen || !wasGrouped.includes(id);
        const pickerClosed = hadMembers.includes(id) && !members.includes(id);
        if (formed || pickerClosed) options.expandedVolumes.add(id);
      }
    },
    { immediate: true },
  );
}
