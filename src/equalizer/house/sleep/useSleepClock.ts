// What a page shows of the sleep timers: a clock that ticks each second while it is shown, and
// each room's timer as Music Assistant has it, with the fade this app adds. Claude AI, 2026-12-20.
import { formatDuration } from "@/helpers/utils";
import { api } from "@/plugins/api";
import { onBeforeUnmount, onMounted, ref } from "vue";
import { sleepStore } from "./store";
import { fading, SAME_END_MS, serverEnd, timerOwner } from "./timer";

export interface SleepView {
  /** the player that holds the timer */
  owner: string;
  /** ms left */
  left: number;
  /** "12:34" */
  text: string;
  /** the fade minutes when this app fades it, null when it only stops */
  fade: number | null;
  fadingNow: boolean;
}

export function useSleepClock() {
  const now = ref(Date.now());
  let timer: ReturnType<typeof setInterval> | undefined;
  onMounted(() => {
    timer = setInterval(() => (now.value = Date.now()), 1000);
  });
  onBeforeUnmount(() => clearInterval(timer));

  /** The timer running for the speaker (or the group it plays in), or null. */
  function sleepOf(playerId: string): SleepView | null {
    const owner = timerOwner(playerId, api.players);
    const end = serverEnd(api.players[owner]);
    if (end === null || end <= now.value) return null;
    const rec = sleepStore.state.value.timers.find(
      (t) => t.playerId === owner && Math.abs(t.endsAt - end) <= SAME_END_MS,
    );
    const left = end - now.value;
    return {
      owner,
      left,
      text: formatDuration(Math.ceil(left / 1000)),
      fade: rec ? rec.fade : null,
      fadingNow: !!rec && fading(rec, now.value),
    };
  }
  return { now, sleepOf };
}
