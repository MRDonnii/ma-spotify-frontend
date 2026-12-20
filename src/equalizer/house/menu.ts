// The house page's entry in the menu, for everyone who may control players. Claude AI, 2026-12-20.
import { Scope } from "@/plugins/api/interfaces";
import { authManager } from "@/plugins/auth";
import { House } from "@lucide/vue";

export const HOUSE_MENU_ITEM = {
  id: "house",
  label: "equalizer.house.title",
  icon: House,
  path: "/house",
  isLibraryNode: false,
  group: "plugins" as const,
  available: () => authManager.hasScope(Scope.PLAYERS_CONTROL),
};
