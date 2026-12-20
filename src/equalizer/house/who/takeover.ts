// A warning when the user picks a speaker someone else listens to: what they start replaces
// that music. Once per speaker and person in a session. Claude AI, 2026-12-20.
import { api } from "@/plugins/api";
import { $t } from "@/plugins/i18n";
import { store } from "@/plugins/store";
import { watch } from "vue";
import { toast } from "vue-sonner";
import { playingUser, someoneElse, userName } from "../owner";

const warned = new Set<string>();
let stop: (() => void) | null = null;

/** The words of the warning for a speaker someone else plays on, or null when nobody does. */
export async function takeOverText(playerId: string): Promise<string | null> {
  const user = playingUser(playerId);
  if (!user || !someoneElse(playerId)) return null;
  const room = api.players[playerId]?.name ?? playerId;
  const name = await userName(user);
  return name
    ? $t("equalizer.house.who.takeover", [name, room])
    : $t("equalizer.house.who.takeover_unknown", [room]);
}

async function check(playerId: string | undefined) {
  if (!playerId) return;
  const user = playingUser(playerId);
  if (!user || !someoneElse(playerId)) return;
  const key = `${playerId}|${user}`;
  if (warned.has(key)) return;
  warned.add(key);
  const text = await takeOverText(playerId);
  if (text) toast.warning(text);
}

/** How long after the speakers are known a change still counts as the app restoring the speaker
 *  it had, rather than a choice the user makes. */
export const RESTORE_MS = 4000;

/** Starts watching which speaker is picked; a second call does nothing. The speaker the app
 *  comes back to when it opens is no choice, so nothing is said until the speakers have been
 *  known for a moment; from then on every pick counts, also the first one. */
export function watchTakeOver(): () => void {
  if (stop) return stop;
  let restoring = true;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const stopLoaded = watch(
    () => Object.keys(api.players).length > 0,
    (loaded) => {
      if (!loaded || timer) return;
      timer = setTimeout(() => (restoring = false), RESTORE_MS);
    },
    { immediate: true },
  );
  const stopPick = watch(
    () => store.activePlayerId,
    (id) => !restoring && void check(id),
  );
  stop = () => {
    stopLoaded();
    stopPick();
    clearTimeout(timer);
    stop = null;
  };
  return stop;
}

/** For tests: forget who was warned about. */
export function resetTakeOver() {
  warned.clear();
}
