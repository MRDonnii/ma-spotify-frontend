// "Wake the speaker": starts the session of a speaker that chimes, watches that it is still
// there, and ends it again. Claude AI, 2026-12-20.
import { api } from "@/plugins/api";
import { PlaybackState } from "@/plugins/api/interfaces";
import { computed, onBeforeUnmount, ref, watch, type Ref } from "vue";
import { wakeSpeaker } from "./session";
import { sessionAlive, wakeNeed } from "./wake";

const CHECK_MS = 500;

export function useWake(playerId: Ref<string>) {
  const phase = ref<"asleep" | "waking" | "ready">("asleep");
  /** it was awake, but its session has ended */
  const lapsed = ref(false);
  const preferred = ref<string | null>(null);
  const player = computed(() => api.players[playerId.value]);
  const need = computed(() =>
    player.value
      ? wakeNeed(
          player.value,
          api.providers[player.value.provider]?.domain,
          preferred.value,
        )
      : "none",
  );
  watch(
    playerId,
    async (id) => {
      preferred.value = null;
      if (!id) return;
      try {
        const value = await api.getPlayerConfigValue(
          id,
          "preferred_output_protocol",
        );
        if (id === playerId.value)
          preferred.value = typeof value === "string" ? value : null;
      } catch {
        // without it the most likely output decides
      }
    },
    { immediate: true },
  );

  let idleSince: number | null = null;
  /** counts up when a session is given up, also one still being woken */
  let round = 0;
  let timer: ReturnType<typeof setInterval> | undefined;
  const stillAwake = () => {
    const state = player.value?.playback_state;
    if (state !== PlaybackState.IDLE) idleSince = null;
    else idleSince ??= Date.now();
    return sessionAlive(state, idleSince, Date.now());
  };
  function check() {
    if (phase.value !== "ready" || stillAwake()) return;
    phase.value = "asleep";
    lapsed.value = true;
  }

  async function wake(signal?: AbortSignal) {
    const id = playerId.value;
    const mine = ++round;
    phase.value = "waking";
    lapsed.value = false;
    idleSince = null;
    try {
      await wakeSpeaker(id, signal);
      if (mine !== round) {
        await api.queueCommandStop(id);
        return;
      }
      phase.value = "ready";
      clearInterval(timer);
      timer = setInterval(check, CHECK_MS);
    } catch (err) {
      phase.value = "asleep";
      throw err;
    }
  }

  /** Ends the session: the speaker is silent until the user presses play. */
  async function release() {
    clearInterval(timer);
    round++;
    const held = phase.value !== "asleep";
    phase.value = "asleep";
    lapsed.value = false;
    if (held) await api.queueCommandStop(playerId.value);
  }
  onBeforeUnmount(() => void release().catch(() => undefined));

  return { phase, lapsed, need, wake, check, release };
}
