// The Equalizer entry of the menu (sidebar, mobile menu), next to the plugins. Claude AI.
import { Scope } from "@/plugins/api/interfaces";
import { authManager } from "@/plugins/auth";
import { SlidersHorizontal } from "@lucide/vue";

export const EQUALIZER_MENU_ITEM = {
  id: "equalizer",
  label: "spotify.eq.title",
  icon: SlidersHorizontal,
  path: "/equalizer",
  isLibraryNode: false,
  group: "plugins" as const,
  // the page changes the speakers' DSP, so it is for those who may
  available: () => authManager.hasScope(Scope.CONFIG_PLAYERS_WRITE),
};
