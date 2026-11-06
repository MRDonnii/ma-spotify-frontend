import { store } from "@/plugins/store";
import { dockedPanelAvailable, toggleSidePanel } from "@/spotify/panel";

export const isPlayerQueueControlDisabled = function (): boolean {
  return (
    !store.activePlayerQueue ||
    !store.activePlayerId ||
    (store.showFullscreenPlayer && !store.curQueueItem && !store.showQueueItems)
  );
};

export const togglePlayerQueue = function (): void {
  // Spotify layout: wide screens show the queue in the docked right panel
  if (dockedPanelAvailable.value) {
    toggleSidePanel("queue");
    return;
  }
  if (store.showFullscreenPlayer && store.showQueueItems) {
    store.showQueueItems = false;
    return;
  }
  store.showQueueItems = true;
  store.showFullscreenPlayer = true;
};
