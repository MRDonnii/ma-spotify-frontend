// The Equalizer entry of the menu (sidebar, mobile menu), next to the plugins. Claude AI.
import { Scope } from "@/plugins/api/interfaces";
import { authManager } from "@/plugins/auth";
import { SlidersHorizontal } from "@lucide/vue";
import { PENDING_KEY, PENDING_VOLUME_KEY } from "./measure/pendingKey";

const may = () => authManager.hasScope(Scope.CONFIG_PLAYERS_WRITE);

/** Puts back a speaker's DSP and volume after a measurement or test that was cut off, as soon as the app is
 *  signed in (App.vue: a phone makes no menu before it is opened). */
let checked = false;
export function restoreOnce() {
  if (checked || !may()) return;
  checked = true;
  if (localStorage.getItem(PENDING_VOLUME_KEY))
    void import("./levels/volumeHold").then((m) => m.restorePendingVolume());
  if (!localStorage.getItem(PENDING_KEY)) return;
  void import("./measure/heldDsp").then((m) => m.restorePendingDsp());
}

export const EQUALIZER_MENU_ITEM = {
  id: "equalizer",
  label: "equalizer.title",
  icon: SlidersHorizontal,
  path: "/equalizer",
  isLibraryNode: false,
  group: "plugins" as const,
  // the page changes the speakers' DSP, so it is for those who may
  available: () => {
    restoreOnce();
    return may();
  },
};
