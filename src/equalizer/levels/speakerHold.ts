// One speaker while it is checked: silent, at the volume of the round, and afterwards as it
// was: silent, at its own volume and with its queue where it stood. Claude AI, 2026-12-20.
import { api } from "@/plugins/api";
import type { DSPConfig } from "@/plugins/api/interfaces";
import { $t } from "@/plugins/i18n";
import { toast } from "vue-sonner";
import { isEvening } from "../evening/layer";
import { hasPendingDsp, restorePendingDsp, silence } from "../measure/session";
import {
  rememberQueue,
  tidyQueue,
  type QueuePlace,
} from "../measure/testQueue";
import { blocked } from "./blocked";
import { holdVolume, type VolumeHold } from "./volumeHold";

const left = () => new DOMException("left", "AbortError");

export function speakerHold() {
  let hold: VolumeHold | null = null;
  let speaker = "";
  let at = 0;
  let place: QueuePlace | undefined;
  /** counts up at every release: what was asked for before it comes too late */
  let round = 0;

  /** Makes the speaker ready, or sees that it still is. Its DSP as it is now. */
  async function prepare(id: string, volume: number): Promise<DSPConfig> {
    // the round got its volume from another page meanwhile
    if (hold && at !== volume) await release();
    const mine = round;
    // it may have been grouped since the first place: the others would play too
    const why = blocked(api.players[id]);
    if (why) throw new Error($t(`equalizer.levels.blocked.${why}`));
    /** its softer peaks cannot be told from a quiet room */
    const read = async () => {
      const config = await api.getDSPConfig(id);
      if (mine !== round) throw left();
      if (isEvening(config)) throw new Error($t("equalizer.levels.evening_on"));
      return config;
    };
    if (!hold) {
      if (hasPendingDsp()) await restorePendingDsp();
      if (hasPendingDsp()) throw new Error($t("equalizer.measure.still_held"));
      // before its volume is touched: evening mode may limit that
      await read();
      await silence(id);
      const stood = await rememberQueue(id);
      if (mine !== round) throw left();
      const held = await holdVolume(id, volume);
      if (mine !== round) {
        await held.restore();
        throw left();
      }
      hold = held;
      speaker = id;
      at = volume;
      place = stood;
    }
    return read();
  }

  async function release() {
    round++;
    const held = hold;
    hold = null;
    if (!held) return;
    const id = speaker;
    try {
      // silent before its volume goes back up, also when the test sound has only just been sent
      await api.queueCommandStop(id);
      await silence(id);
    } catch {
      // its volume is put back all the same
    }
    try {
      await held.restore();
    } catch {
      toast.error($t("equalizer.levels.volume_not_back"));
    }
    // otherwise the test sound would play again at the next press of play
    await tidyQueue(id, place).catch(() => undefined);
  }
  /** A tab that closes cannot wait for an answer: everything is sent at once. */
  function leaveNow() {
    round++;
    if (!hold) return;
    void api.queueCommandStop(speaker).catch(() => undefined);
    hold.restoreNow();
    hold = null;
  }

  return {
    prepare,
    release,
    leaveNow,
    /** nobody has turned it up or down since */
    still: () => !!hold?.still(),
  };
}
