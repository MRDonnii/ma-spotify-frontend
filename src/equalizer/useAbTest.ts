// A/B: a speaker's EQ off and on while music plays, at the same loudness. The server restarts
// playback for every DSP change, so one switch runs at a time, and the speaker's own setting is
// put back exactly at the end, on an error, and after a closed tab (session.ts). Claude AI.
import { api } from "@/plugins/api";
import { PlaybackState, type DSPConfig } from "@/plugins/api/interfaces";
import { $t } from "@/plugins/i18n";
import { computed, onBeforeUnmount, onMounted, ref, type Ref } from "vue";
import { withoutEvening, withPaused } from "./evening/layer";
import { abPlan, abProblem, type AbPlan, type AbProblem } from "./levelMatch";
import {
  clearPendingDsp,
  hasPendingDsp,
  holdDsp,
  restorePendingDsp,
  type HeldDsp,
} from "./measure/session";

/** The stream needs a moment to stop before its restart can be seen. */
const SETTLE_MS = 1200;
const RESTART_TIMEOUT_MS = 10_000;
const POLL_MS = 150;
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export function useAbTest(playerId: Ref<string>) {
  const running = ref(false);
  const withEq = ref(true);
  const switching = ref(false);
  const problem = ref<AbProblem>(null);
  const plan = ref<AbPlan | null>(null);
  const playing = computed(
    () => api.players[playerId.value]?.playback_state === PlaybackState.PLAYING,
  );

  let target = "";
  let original: DSPConfig | null = null;
  let onSpeaker: DSPConfig | null = null;
  let restore: HeldDsp | null = null;

  async function prepare() {
    // an earlier test or measurement that could not put a DSP back goes first
    if (hasPendingDsp()) await restorePendingDsp();
    if (hasPendingDsp()) throw new Error($t("equalizer.measure.still_held"));
    target = playerId.value;
    original = await api.getDSPConfig(target);
    onSpeaker = original;
    withEq.value = true;
    // evening mode is put back with the rest, and is no part of what is compared
    const normal = withoutEvening(original);
    problem.value = abProblem(normal);
    if (problem.value) {
      plan.value = null;
      return;
    }
    const made = abPlan(normal);
    plan.value = {
      ...made,
      withEq: withPaused(made.withEq, original),
      withoutEq: withPaused(made.withoutEq, original),
    };
  }

  async function put(config: DSPConfig) {
    if (config === onSpeaker) return;
    // named before it is sent, and again as the server keeps it
    if (restore) restore.changed(config);
    else restore = holdDsp(target, original!, config);
    onSpeaker = config;
    await api.saveDSPConfig(target, config);
    restore?.changed(await api.getDSPConfig(target));
    await wait(SETTLE_MS);
    const until = Date.now() + RESTART_TIMEOUT_MS;
    while (!playing.value && Date.now() < until) await wait(POLL_MS);
  }

  async function run(config: DSPConfig, eq: boolean) {
    switching.value = true;
    try {
      await put(config);
      withEq.value = eq;
    } catch (err) {
      await stop();
      throw err;
    } finally {
      switching.value = false;
    }
  }

  /** Starts with the EQ on, turned down if it is the louder of the two. */
  async function start() {
    if (!plan.value || switching.value) return;
    running.value = true;
    await run(plan.value.withEq, true);
  }
  async function toggle() {
    if (!plan.value || !running.value || switching.value) return;
    if (withEq.value) await run(plan.value.withoutEq, false);
    else await run(plan.value.withEq, true);
  }
  async function stop() {
    running.value = false;
    const put = restore;
    restore = null;
    if (!put) return;
    if (onSpeaker === original) {
      // nothing differs, so no need to interrupt the music once more
      clearPendingDsp();
      return;
    }
    await put();
    onSpeaker = original;
    withEq.value = true;
  }

  const leave = () => void stop().catch(() => undefined);
  /** A tab that closes cannot wait for an answer; the next visit checks that it arrived. */
  function leaveNow() {
    if (restore && onSpeaker !== original)
      void api.saveDSPConfig(target, original!).catch(() => undefined);
  }
  onMounted(() => window.addEventListener("pagehide", leaveNow));
  onBeforeUnmount(() => {
    window.removeEventListener("pagehide", leaveNow);
    leave();
  });

  return {
    running,
    withEq,
    switching,
    problem,
    plan,
    playing,
    prepare,
    start,
    toggle,
    stop,
  };
}
