import { api } from "@/plugins/api";
import {
  EventType,
  MediaType,
  SortDirection,
  SortField,
  type EventMessage,
  type Playlist,
} from "@/plugins/api/interfaces";
import { toast } from "vue-sonner";
import { $t } from "@/plugins/i18n";
import { onBeforeUnmount, onMounted, ref } from "vue";

/** The sidebar and library page list every library playlist; past this many the
 *  list page (with paging) is the better place to browse them. */
const PLAYLIST_LIMIT = 500;
const REFRESH_DEBOUNCE_MS = 800;

const playlists = ref<Playlist[]>([]);
const loaded = ref(false);
let users = 0;
let unsubscribe: (() => void) | undefined;
let refreshTimer: ReturnType<typeof setTimeout> | undefined;

async function load() {
  try {
    playlists.value = await api.getLibraryPlaylists(
      undefined,
      undefined,
      PLAYLIST_LIMIT,
      0,
      SortField.LAST_PLAYED,
      SortDirection.DESC,
    );
    loaded.value = true;
  } catch {
    toast.error($t("spotify.playlists_load_failed"));
  }
}

function scheduleRefresh(evt: EventMessage) {
  const data = evt.data as { media_type?: MediaType } | undefined;
  if (data?.media_type && data.media_type !== MediaType.PLAYLIST) return;
  clearTimeout(refreshTimer);
  refreshTimer = setTimeout(load, REFRESH_DEBOUNCE_MS);
}

/** Library playlists, shared by every component that lists them so the list
 *  is fetched once and kept fresh from server events. */
export function useLibraryPlaylists() {
  onMounted(() => {
    users++;
    if (users === 1) {
      void load();
      unsubscribe = api.subscribe_multi(
        [
          EventType.MEDIA_ITEM_ADDED,
          EventType.MEDIA_ITEM_UPDATED,
          EventType.MEDIA_ITEM_DELETED,
        ],
        scheduleRefresh,
      );
    }
  });
  onBeforeUnmount(() => {
    users--;
    if (users === 0) {
      unsubscribe?.();
      unsubscribe = undefined;
      clearTimeout(refreshTimer);
    }
  });
  return { playlists, loaded };
}
