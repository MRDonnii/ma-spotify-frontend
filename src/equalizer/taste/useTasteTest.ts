// The listening test on one speaker: two sounds at a time, in an order nobody knows, and the
// speaker's own sound back at the end, whatever the end was. The server restarts the music for
// every change, so one change runs at a time and is waited for. Claude AI, 2026-12-20.
import { api, ConnectionState } from "@/plugins/api";
import { resolvePlayerQueue } from "@/plugins/api/helpers";
import {
  EventType,
  PlaybackState,
  type DSPConfig,
} from "@/plugins/api/interfaces";
import {
  computed,
  onBeforeUnmount,
  onMounted,
  reactive,
  ref,
  shallowRef,
  watch,
  type Ref,
} from "vue";
import { sameChain } from "../applyEq";
import { withoutEvening } from "../evening/layer";
import {
  hasPendingDsp,
  holdDsp,
  restorePendingDsp,
  type HeldDsp,
} from "../measure/session";
import type { EqTaste } from "../model";
import { groupNote } from "../speakers";
import { giveBack, restoreSoon } from "./recover";
import { restarted } from "./restarted";
import {
  nextPair,
  outcome,
  QUICK,
  roundsOf,
  SLOW,
  type Answer,
  type Outcome,
  type Pair,
  type Plan,
} from "./search";
import {
  isTestSound,
  matchLevels,
  variantDsp,
  type Levels,
  type Worn,
} from "./variants";

/** A sound counts as heard after this long. */
const HEARD_MS = 3000;
/** Breaks longer than this: the ear has forgotten the first sound (search.ts, SLOW). */
const SLOW_BREAK_MS = 4000;
/** Nobody answers: the speaker gets its own sound back. */
const IDLE_MS = 10 * 60_000;

export type Side = "A" | "B";
/** Why the test stopped before the end. */
export type Stopped =
  "lost" | "group" | "gone" | "changed" | "busy" | "idle" | "failed" | null;

export function useTasteTest(
  playerId: Ref<string>,
  /** where the speaker stops playing bass, if it was measured */
  limit: Ref<number | undefined>,
  /** the taste the speaker plays with already */
  worn: Ref<Worn | undefined> = ref(undefined),
) {
  const phase = ref<"intro" | "round" | "ending" | "result">("intro");
  const pair = ref<Pair | null>(null);
  const answers = ref<Answer[]>([]);
  const side = ref<Side | null>(null);
  const switching = ref(false);
  const heard = reactive({ A: false, B: false });
  const plan = shallowRef<Plan>(QUICK);
  const result = ref<Outcome | null>(null);
  const stopped = ref<Stopped>(null);
  /** the sound could not be put back yet; it is tried until it can */
  const waiting = ref(false);

  const player = computed(() => api.players[playerId.value]);
  const playing = computed(
    () => player.value?.playback_state === PlaybackState.PLAYING,
  );
  /** music of our own: a line-in or an app's own stream does not pass the DSP */
  const ownMusic = computed(
    () => playing.value && !!resolvePlayerQueue(player.value),
  );
  const ready = computed(
    () =>
      !!player.value?.available && !groupNote(player.value) && ownMusic.value,
  );

  let run = 0;
  let target = "";
  let original: DSPConfig | null = null;
  let onSpeaker: DSPConfig | null = null;
  let levels: Levels | null = null;
  /** as they were when the test began, whatever the page finds out on the way */
  let under: { limit?: number; worn?: Worn } = {};
  let restore: HeldDsp | null = null;
  /** done once the speaker has its own sound back */
  let over: Promise<void> = Promise.resolve();
  let breaks: number[] = [];
  let lastSign = Date.now();
  let turn: Promise<unknown> = Promise.resolve();

  async function play(taste: EqTaste, as: Side) {
    const mine = run;
    switching.value = true;
    const job = turn.then(async () => {
      if (mine !== run || !original || !levels) return;
      const config = variantDsp(
        withoutEvening(original),
        taste,
        levels,
        under.limit,
        under.worn,
      );
      const wasPlaying = playing.value;
      // named before it is sent, and again as the server keeps it
      if (restore) restore.changed(config);
      else restore = holdDsp(target, original, config);
      onSpeaker = config;
      await api.saveDSPConfig(target, config);
      if (mine !== run) return;
      restore.changed(await api.getDSPConfig(target));
      if (wasPlaying)
        breaks.push(
          await restarted(
            () => playing.value,
            () => mine === run,
          ),
        );
    });
    turn = job.catch(() => undefined);
    try {
      await job;
      if (mine === run) side.value = as;
    } catch {
      if (mine === run) await stop("failed");
    } finally {
      if (mine === run) switching.value = false;
    }
  }

  // ---------- heard ----------
  let listening: ReturnType<typeof setTimeout> | undefined;
  watch([side, switching, playing, pair], () => {
    clearTimeout(listening);
    const now = side.value;
    if (!now || switching.value || !playing.value) return;
    listening = setTimeout(() => (heard[now] = true), HEARD_MS);
  });

  // ---------- the test ----------
  async function start() {
    if (!ready.value || phase.value === "round" || phase.value === "ending")
      return;
    const mine = ++run;
    stopped.value = null;
    result.value = null;
    answers.value = [];
    plan.value = QUICK;
    breaks = [];
    side.value = null;
    pair.value = null;
    switching.value = true;
    phase.value = "round";
    lastSign = Date.now();
    try {
      await turn;
      // an earlier test or measurement that could not put a DSP back goes first
      if (hasPendingDsp()) await restorePendingDsp();
      if (hasPendingDsp()) throw new Error("a DSP setting still waits");
      target = playerId.value;
      const config = await api.getDSPConfig(target);
      if (mine !== run) return;
      if (isTestSound(config)) {
        await stop("busy");
        return;
      }
      original = config;
      onSpeaker = config;
      under = { limit: limit.value, worn: worn.value };
      levels = matchLevels(withoutEvening(config), under.limit, under.worn);
      await next();
    } catch {
      if (mine === run) await stop("failed");
    }
  }

  async function next() {
    pair.value = nextPair(answers.value, plan.value);
    heard.A = heard.B = false;
    side.value = null;
    if (pair.value) {
      await play(pair.value.first, "A");
      return;
    }
    const found = outcome(answers.value);
    if (await end()) {
      result.value = found;
      phase.value = "result";
    }
  }

  async function listen(to: Side) {
    lastSign = Date.now();
    if (!pair.value || switching.value || side.value === to) return;
    await play(to === "A" ? pair.value.first : pair.value.second, to);
  }

  async function choose(best: Side | "same") {
    lastSign = Date.now();
    if (!pair.value || switching.value || !heard.A || !heard.B) return;
    answers.value = [
      ...answers.value,
      {
        pair: pair.value,
        choice: best === "same" ? "same" : best === "A" ? "first" : "second",
      },
    ];
    // known after the first round, and then kept: the test does not change on the way
    if (answers.value.length === 1 && breaks.length) {
      const middle = [...breaks].sort((a, b) => a - b)[breaks.length >> 1];
      if (middle > SLOW_BREAK_MS) plan.value = SLOW;
    }
    await next();
  }

  /** The speaker's own sound back. Says whether this was still the same test. */
  async function end(): Promise<boolean> {
    const mine = ++run;
    phase.value = "ending";
    pair.value = null;
    side.value = null;
    let settled!: () => void;
    over = new Promise<void>((r) => (settled = r));
    // a change on its way out would otherwise overtake this
    await turn;
    const put = restore;
    restore = null;
    try {
      if (put) await giveBack(target, original!, put);
      settled();
    } catch {
      waiting.value = true;
      void restoreSoon().finally(() => {
        waiting.value = false;
        settled();
      });
    }
    onSpeaker = original;
    switching.value = false;
    return mine === run;
  }
  /** Done when the speaker has its own sound again, also when something else ended the test. */
  async function stop(why: Stopped = null) {
    if (phase.value === "round") {
      stopped.value = why;
      if (await end()) phase.value = "intro";
    }
    await over;
  }

  // ---------- what can go wrong on the way ----------
  const connected = () =>
    api.state.value !== ConnectionState.RECONNECTING &&
    api.state.value !== ConnectionState.DISCONNECTED &&
    api.state.value !== ConnectionState.FAILED;
  watch(
    () => api.state.value,
    () => {
      if (!connected()) void stop("lost");
    },
  );
  // the page shows another speaker now
  watch(playerId, () => void stop());
  watch(
    () => [!!player.value?.available, player.value && groupNote(player.value)],
    ([here, note]) => {
      if (phase.value !== "round" || !connected()) return;
      if (!here) void stop("gone");
      else if (note) void stop("group");
    },
  );
  const idle = setInterval(checkIdle, 30_000);
  function checkIdle() {
    if (phase.value === "round" && Date.now() - lastSign > IDLE_MS)
      void stop("idle");
  }
  // a page that closes has no time to wait for an answer: the next visit sees that it arrived
  const leave = () => {
    if (!restore || !original) return;
    run++;
    void api.saveDSPConfig(target, original).catch(() => undefined);
  };
  // taken out of memory again instead of loaded: the test is over
  const back = (e: PageTransitionEvent) => {
    if (e.persisted && phase.value === "round") void end().then(toIntro);
  };
  const toIntro = () => void (phase.value = "intro");
  let unsubscribe: (() => void) | undefined;
  onMounted(() => {
    window.addEventListener("pagehide", leave);
    window.addEventListener("pageshow", back);
    document.addEventListener("visibilitychange", checkIdle);
    unsubscribe = api.subscribe(
      EventType.PLAYER_DSP_CONFIG_UPDATED,
      (evt: { object_id?: string; data?: unknown }) => {
        if (evt.object_id !== target || phase.value !== "round") return;
        const now = evt.data as DSPConfig | undefined;
        if (!onSpeaker || !Array.isArray(now?.filters)) return;
        if (!sameChain(onSpeaker, now)) void stop("changed");
      },
    );
  });
  onBeforeUnmount(() => {
    window.removeEventListener("pagehide", leave);
    window.removeEventListener("pageshow", back);
    document.removeEventListener("visibilitychange", checkIdle);
    unsubscribe?.();
    clearInterval(idle);
    clearTimeout(listening);
    void stop();
  });

  return reactive({
    phase,
    pair,
    side,
    switching,
    heard,
    round: computed(() => answers.value.length + 1),
    rounds: computed(() => roundsOf(plan.value)),
    slow: computed(() => plan.value === SLOW),
    result,
    stopped,
    waiting,
    playing,
    ready,
    start,
    listen,
    choose,
    stop,
  });
}
export type TasteTest = ReturnType<typeof useTasteTest>;
