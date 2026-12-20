// The part of evening mode that works by itself while a page of the app is open, whichever
// page that is: it makes the planned changes, keeps Home Assistant's presets in step, and
// lifts the volume limit when evening mode was switched off elsewhere. Claude AI, 2026-12-20.
import { api, ConnectionState } from "@/plugins/api";
import { EventType, Scope } from "@/plugins/api/interfaces";
import { authManager } from "@/plugins/auth";
import { $t } from "@/plugins/i18n";
import { store } from "@/plugins/store";
import { watch } from "vue";
import { toast } from "vue-sonner";
import { hasPendingDsp, retryPendingDsp } from "../measure/session";
import { isBare } from "../rooms/chain";
import { eqCandidates } from "../speakers";
import {
  isPlaying,
  isTried,
  keepPresets,
  liftLimit,
  readEvening,
  switchEvening,
} from "./control";
import { look, nextStep, type Seen } from "./election";
import { isEvening, withoutEvening } from "./layer";
import { due, planFor, type Change } from "./schedule";
import { without } from "./state";
import { eveningState, updateEvening } from "./store";

const TICK_MS = 10_000;
/** Pages that were open together do not all write at the same moment. */
const SPREAD_MS = 2500;
const FOLLOW_MS = 4000;
/** Longer than a measurement takes. */
const SURE_MS = 6 * 60_000;
const MAX_FAILURES = 3;
const me = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;

const seen = new Map<string, Seen | null>();
const failures = new Map<string, number>();
/** when each speaker's DSP last changed, whoever did it */
const changedAt = new Map<string, number>();
export const noteChange = (id: string) => void changedAt.set(id, Date.now());
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

const mayRun = () =>
  !!store.currentUser &&
  api.state.value === ConnectionState.INITIALIZED &&
  authManager.hasScope(Scope.CONFIG_PLAYERS_WRITE);

const dueNow = (id: string): Change | null =>
  due({
    plan: planFor(eveningState.value.plans, id),
    now: Date.now(),
    done: eveningState.value.done[id] ?? 0,
    playing: isPlaying(id),
  });
/** Its sound went off a moment ago, as while it is measured from another device. A change now
 *  would spoil the measurement, and the sound it is to get back. */
async function mayBeMeasured(id: string): Promise<boolean> {
  if (Date.now() - (changedAt.get(id) ?? 0) >= SURE_MS) return false;
  const config = await api.getDSPConfig(id);
  return isBare(withoutEvening(config)) || isTried(config);
}
const keyOf = (id: string, change: Change) => `${id}@${change.at}`;

/** Makes the changes that are due and are this page's to make. */
export async function runPlan(): Promise<void> {
  if (!mayRun()) return;
  // a speaker that waits for its own sound would keep evening mode waiting too
  await retryPendingDsp();
  if (eveningState.value.by !== "app" || hasPendingDsp()) return;
  const ids = eqCandidates(Object.values(api.players))
    .filter((p) => p.available)
    .map((p) => p.player_id);
  const now = Date.now();
  const claim: string[] = [];
  const act: string[] = [];
  for (const id of ids) {
    const change = dueNow(id);
    if (!change) continue;
    const key = keyOf(id, change);
    if ((failures.get(key) ?? 0) >= MAX_FAILURES) continue;
    if (await mayBeMeasured(id)) continue;
    const known = look(seen.get(id), eveningState.value.claims[id], now);
    seen.set(id, known);
    const step = nextStep(known, key, me, now);
    if (step === "claim") claim.push(id);
    if (step === "act") act.push(id);
  }
  if (claim.length) await claimAll(claim);
  if (act.length) await actAll(act);
}

async function claimAll(ids: string[]) {
  await updateEvening((s) => {
    const claims = { ...s.claims };
    for (const id of ids) {
      const change = dueNow(id);
      if (change) claims[id] = { key: keyOf(id, change), by: me };
    }
    return { ...s, claims };
  }, true);
}

async function actAll(ids: string[]) {
  // what the server has now: another page may have done it, or taken the claim
  if (!(await updateEvening(() => null, true))) return;
  const mine = ids.flatMap((id) => {
    const change = dueNow(id);
    const claim = eveningState.value.claims[id];
    return change && claim?.by === me && claim.key === keyOf(id, change)
      ? [{ id, change }]
      : [];
  });
  // together, so a group restarts its music once and not once per speaker
  const done = await Promise.all(
    mine.map(async ({ id, change }) => {
      try {
        const differs = (await readEvening(id)) !== change.evening;
        if (differs) {
          await switchEvening(id, change.evening);
          toast.info(
            $t(`equalizer.evening.${change.evening ? "went_on" : "went_off"}`, [
              api.players[id]?.name ?? id,
            ]),
          );
        }
        return id;
      } catch (err) {
        const key = keyOf(id, change);
        const n = (failures.get(key) ?? 0) + 1;
        failures.set(key, n);
        if (n === MAX_FAILURES)
          toast.error(
            $t("equalizer.evening.failed", [
              api.players[id]?.name ?? id,
              (err as Error)?.message ?? String(err),
            ]),
          );
        return null;
      }
    }),
  );
  const now = Date.now();
  await updateEvening((s) => {
    const next = { ...s, done: { ...s.done } };
    for (const { id } of mine) next.claims = without(next.claims, id);
    for (const id of done) if (id) next.done[id] = now;
    return next;
  }, true);
}

// ---------- following what the speakers play ----------
const timers = new Map<string, ReturnType<typeof setTimeout>>();
function follow(id: string, delay = FOLLOW_MS, sure = false) {
  clearTimeout(timers.get(id));
  timers.set(
    id,
    setTimeout(() => {
      timers.delete(id);
      void catchUp(id, sure);
    }, delay),
  );
}
async function catchUp(id: string, sure: boolean) {
  if (!mayRun()) return;
  try {
    if (eveningState.value.limits[id]) {
      const config = await api.getDSPConfig(id);
      // out of the way for a test, and back after it: the limit stays
      if (hasPendingDsp() || (!sure && isTried(config)))
        return follow(id, SURE_MS, true);
      if (!isEvening(config)) await liftLimit(id);
    }
    if ((await keepPresets(id, sure)) === "later") follow(id, SURE_MS, true);
  } catch {
    // the server is away for a moment: the next change or visit does it
  }
}

let started = false;
export function startEvening(): void {
  if (started) return;
  started = true;
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      await runPlan();
    } catch {
      // tried again at the next tick
    } finally {
      running = false;
    }
  };
  void wait(Math.random() * SPREAD_MS).then(() => {
    void tick();
    setInterval(() => void tick(), TICK_MS + Math.random() * SPREAD_MS);
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") void tick();
  });
  api.subscribe(
    EventType.PLAYER_DSP_CONFIG_UPDATED,
    (evt: { object_id?: string }) => {
      if (!evt.object_id) return;
      noteChange(evt.object_id);
      follow(evt.object_id);
    },
  );
  // what changed while no page was open, and a sound changed in the settings
  watch(
    () => [
      api.state.value === ConnectionState.INITIALIZED,
      JSON.stringify([
        eveningState.value.sound,
        eveningState.value.own,
        eveningState.value.presets,
      ]),
    ],
    () => {
      const { presets, limits } = eveningState.value;
      for (const id of new Set([
        ...Object.keys(presets),
        ...Object.keys(limits),
      ]))
        follow(id);
    },
    { immediate: true },
  );
}
