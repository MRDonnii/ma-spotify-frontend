import { store } from "@/plugins/store";
import { useWindowSize } from "@vueuse/core";
import { computed, reactive, watch } from "vue";

/** Below this width the side panel would squeeze the page too much, so the
 *  queue and the speakers keep their upstream popout/fullscreen surfaces. */
export const DOCKED_PANEL_MIN_WIDTH = 1000;

export type SidePanelTab = "queue" | "players";

const { width } = useWindowSize();

/** State of the docked right-hand panel (queue / speakers), Spotify style. */
export const sidePanel = reactive({ queueOpen: false, hosts: 0 });

/** True when the queue and speakers open in the docked right panel. */
export const dockedPanelAvailable = computed(
  () =>
    sidePanel.hosts > 0 &&
    !store.mobileLayout &&
    !store.frameless &&
    !store.showFullscreenPlayer &&
    width.value >= DOCKED_PANEL_MIN_WIDTH,
);

/** The tab the docked panel shows, or null while it is closed. The speakers
 *  tab is driven by the upstream store flag so every existing trigger of the
 *  player selector keeps working. */
export const sidePanelTab = computed<SidePanelTab | null>(() => {
  if (!dockedPanelAvailable.value) return null;
  if (store.showPlayersMenu) return "players";
  if (sidePanel.queueOpen) return "queue";
  return null;
});

export function openSidePanel(tab: SidePanelTab) {
  sidePanel.queueOpen = tab === "queue";
  store.showPlayersMenu = tab === "players";
}

export function closeSidePanel() {
  sidePanel.queueOpen = false;
  store.showPlayersMenu = false;
}

export function toggleSidePanel(tab: SidePanelTab) {
  if (sidePanelTab.value === tab) closeSidePanel();
  else openSidePanel(tab);
}

// opening the speakers from anywhere replaces the queue tab
watch(
  () => store.showPlayersMenu,
  (open) => {
    if (open) sidePanel.queueOpen = false;
  },
);
