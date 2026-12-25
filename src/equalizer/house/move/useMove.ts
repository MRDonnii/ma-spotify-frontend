// Moving the music with one tap, asking first when it takes someone else's music away or puts
// an end to what someone else plays in the new room. Claude AI, 2026-12-20.
import { unlockAudioFor } from "@/helpers/web_player_audio";
import { api } from "@/plugins/api";
import { store } from "@/plugins/store";
import { getPlayerDisplayName } from "@/helpers/players";
import type { Player } from "@/plugins/api/interfaces";
import { $t } from "@/plugins/i18n";
import { ref } from "vue";
import { toast } from "vue-sonner";
import { playingUser, someoneElse, userName } from "../owner";
import { dropOverTimers, startSleep } from "../sleep/run";
import { serverEnd } from "../sleep/timer";
import type { MoveSource } from "./sources";

export interface MoveQuestion {
  text: string;
  answer: (yes: boolean) => void;
}

const nameOfUser = async (playerId: string) => {
  const id = playingUser(playerId);
  return (id && (await userName(id))) || $t("equalizer.house.move.someone");
};

export function useMove() {
  const question = ref<MoveQuestion | null>(null);
  const moving = ref<string | null>(null);

  const ask = (text: string) =>
    new Promise<boolean>((resolve) => {
      question.value = {
        text,
        answer: (yes) => {
          question.value = null;
          resolve(yes);
        },
      };
    });

  /** Says whether the music moved. */
  async function move(from: MoveSource, target: Player): Promise<boolean> {
    if (moving.value) return false;
    const lines: string[] = [];
    if (someoneElse(from.player.player_id))
      lines.push(
        $t("equalizer.house.move.confirm_from", [
          await nameOfUser(from.player.player_id),
          getPlayerDisplayName(from.player),
        ]),
      );
    if (someoneElse(target.player_id))
      lines.push(
        $t("equalizer.house.move.confirm_to", [
          await nameOfUser(target.player_id),
          getPlayerDisplayName(target),
        ]),
      );
    if (lines.length && !(await ask(lines.join(" ")))) return false;
    moving.value = target.player_id;
    try {
      // like helpers/queue_transfer, but waiting for the server's answer, so a move that did
      // not happen is never reported as done
      if (!(await unlockAudioFor(target))) return false;
      const runningEnd = serverEnd(from.player);
      const remainingMin =
        runningEnd && runningEnd > Date.now() + 30_000
          ? Math.max(1, Math.round((runningEnd - Date.now()) / 60_000))
          : null;
      await api.sendCommand("player_queues/transfer", {
        source_queue_id: from.queue.queue_id,
        target_queue_id: target.player_id,
      });
      if (remainingMin !== null) {
        await dropOverTimers([from.player.player_id], true).catch(
          () => undefined,
        );
        await startSleep(target.player_id, remainingMin, {
          quiet: true,
        }).catch(() => undefined);
      }
      store.activePlayerId = target.player_id;
      toast.success(
        $t("equalizer.house.move.moved", [
          getPlayerDisplayName(from.player),
          getPlayerDisplayName(target),
        ]),
      );
      return true;
    } catch (err) {
      toast.error(
        $t("equalizer.house.move.failed", [
          (err as Error)?.message ?? String(err),
        ]),
      );
      return false;
    } finally {
      moving.value = null;
    }
  }

  return { question, moving, move };
}
