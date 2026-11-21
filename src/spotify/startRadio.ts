// Spotify layout (Claude AI, 2026-11-21): "Start radio" like Spotify's. Upstream only offers
// "View endless mix", which opens the radio playlist; this plays it at once on the active
// speaker, replacing the queue. The radio is the server's own `radio_playlist` (the seed's
// tracks plus similar tracks), so no new server feature is involved.
import type { ContextMenuItem } from "@/helpers/context_menu_item";
import { radioSupported } from "@/helpers/radio";
import api from "@/plugins/api";
import {
  QueueOption,
  type MediaItemTypeOrItemMapping,
} from "@/plugins/api/interfaces";
import { $t } from "@/plugins/i18n";
import { store } from "@/plugins/store";
import { Radio } from "@lucide/vue";
import { toast } from "vue-sonner";

const RADIO_PLAYLIST_PROVIDER = "radio_playlist";

/** Plays the item's radio now on the active speaker. */
export async function startRadio(
  item: MediaItemTypeOrItemMapping,
): Promise<void> {
  try {
    const radio = await api.getPlaylist(item.uri, RADIO_PLAYLIST_PROVIDER);
    await api.playMedia(radio, QueueOption.REPLACE, {
      suppressGlobalError: true,
    });
    toast.success($t("spotify.radio_started", [item.name]));
  } catch {
    toast.error($t("spotify.radio_failed", [item.name]));
  }
}

/** The "Start radio" menu entry, or nothing when the item cannot seed a radio. */
export function startRadioMenuItem(
  item: MediaItemTypeOrItemMapping,
): ContextMenuItem[] {
  if (!radioSupported(item)) return [];
  return [
    {
      label: "spotify.start_radio",
      labelArgs: [],
      action: () => void startRadio(item),
      icon: Radio,
      disabled: !store.activePlayer,
    },
  ];
}
