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

/** Starts watching which speaker is picked; a second call does nothing. */
export function watchTakeOver(): () => void {
  stop ??= watch(
    () => store.activePlayerId,
    // not the speaker the app comes back to when it opens, only one the user picks
    (id, before) => before !== undefined && void check(id),
  );
  return () => {
    stop?.();
    stop = null;
  };
}

/** For tests: forget who was warned about. */
export function resetTakeOver() {
  warned.clear();
}
