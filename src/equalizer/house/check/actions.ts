// The speaker check's buttons: put a problem right, or play a short test sound. Each says how
// it went in a toast. Claude AI, 2026-12-20.
import { api } from "@/plugins/api";
import { $t } from "@/plugins/i18n";
import { toast } from "vue-sonner";
import type { FixAction } from "./problems";

/** The test sound in the app's public folder, served by Music Assistant's own web server. */
export const TEST_SOUND_FILE = "assets/house-test-chime.wav";
const QUIET = { suppressGlobalError: true } as const;

/** Where the speaker fetches the test sound: Music Assistant's own address, so the server can
 *  reach it whatever address the app was opened on (as the room measurement does). */
export function testSoundUrl(): string | null {
  const info = api.serverInfo.value;
  const base = (info?.internal_url || info?.base_url || "").replace(/\/+$/, "");
  return base.startsWith("http") ? `${base}/${TEST_SOUND_FILE}` : null;
}

/** Plays the test sound as an announcement: Music Assistant pauses what plays, plays the sound
 *  and carries on, and the queue stays exactly as it was. Says whether it was played. */
export async function playTestSound(
  playerId: string,
  name: string,
): Promise<boolean> {
  const url = testSoundUrl();
  if (!url) {
    toast.error($t("equalizer.house.check.test_no_address"));
    return false;
  }
  try {
    await api.sendCommand(
      "players/cmd/play_announcement",
      { player_id: playerId, url, pre_announce: false },
      QUIET,
    );
    toast.success($t("equalizer.house.check.test_done", [name]));
    return true;
  } catch {
    toast.error($t("equalizer.house.check.test_failed", [name]));
    return false;
  }
}

const COMMANDS: Record<FixAction, [string, Record<string, unknown>]> = {
  power: ["power", { powered: true }],
  unmute: ["volume_mute", { muted: false }],
  ungroup: ["ungroup", {}],
};

/** Puts one problem right. Says whether Music Assistant took the command. */
export async function fixSpeaker(
  playerId: string,
  name: string,
  action: FixAction,
): Promise<boolean> {
  const [command, args] = COMMANDS[action];
  try {
    await api.playerCommand(playerId, command, args, QUIET);
    toast.success($t(`equalizer.house.check.fixed.${action}`, [name]));
    return true;
  } catch {
    toast.error($t("equalizer.house.check.fix_failed", [name]));
    return false;
  }
}
