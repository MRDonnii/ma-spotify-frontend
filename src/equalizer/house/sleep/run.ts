// Starting, ending and carrying out a sleep timer. Music Assistant's own sleep timer stops the
// music, so that happens on time even with no page open. The slow fade before it and putting the
// volume back afterwards are done by any open page of the app that has started this runner,
// from the record in equalizer_sleep; Home Assistant can do all of it instead
// (homeassistant/sleep-timer.yaml). Claude AI, 2026-12-20.
import { api, ConnectionState } from "@/plugins/api";
import { $t } from "@/plugins/i18n";
import { store } from "@/plugins/store";
import { toast } from "vue-sonner";
import { sleepStore } from "./store";
import {
  fadeMinutes,
  fading,
  nextSleepStep,
  roomsToFade,
  TAKEN_OVER_MARGIN,
  timerOwner,
  type SleepRecord,
  type SleepRoom,
} from "./timer";

const TICK_MS = 5000;
const message = (err: unknown) => (err as Error)?.message ?? String(err);
const nameOf = (id: string) => api.players[id]?.name ?? id;

/** what this page last set per speaker, to see a hand on the volume */
const planned = new Map<string, number>();
/** speakers someone turned up during the fade: left alone until the end */
const handsOn = new Set<string>();

export interface StartedSleep {
  owner: string;
  endsAt: number;
}

export interface StartOptions {
  /** say nothing; the caller tells the user */
  quiet?: boolean;
  /** the volume just set on every room, which the speakers may not have reported yet */
  volume?: number | null;
}

/** Starts (or restarts) a sleep timer on the speaker or the group it plays in. Says when it ends,
 *  or null when it could not start; tells the user either way unless `quiet`. */
export async function startSleep(
  playerId: string,
  minutes: number,
  { quiet = false, volume = null }: StartOptions = {},
): Promise<StartedSleep | null> {
  startSleepRunner();
  const owner = timerOwner(playerId, api.players);
  const now = Date.now();
  // a timer started again during its fade keeps the volumes from before it
  // (only one that still runs: an old record of a timer long over holds a stale volume), and a
  // volume the caller has just set wins over any of them
  const found = sleepStore.state.value.timers.find((t) => t.playerId === owner);
  const old =
    found && nextSleepStep(found, api.players, now).kind === "fade"
      ? found
      : undefined;
  const rooms: SleepRoom[] = roomsToFade(owner, api.players).map((r) =>
    volume !== null
      ? { ...r, before: volume }
      : (old?.rooms.find((o) => o.playerId === r.playerId) ?? r),
  );
  let endsAt: number;
  try {
    const at = await api.setSleepTimer(owner, Math.round(minutes * 60));
    endsAt = typeof at === "number" ? at * 1000 : now + minutes * 60_000;
  } catch (err) {
    if (!quiet)
      toast.error(
        $t("equalizer.house.sleep.start_failed", [nameOf(owner), message(err)]),
      );
    return null;
  }
  for (const r of rooms) {
    planned.delete(r.playerId);
    handsOn.delete(r.playerId);
  }
  const record: SleepRecord = {
    playerId: owner,
    endsAt,
    fade: fadeMinutes(minutes),
    startedAt: now,
    rooms,
  };
  const saved = await sleepStore.update(
    (s) => ({
      ...s,
      timers: [...s.timers.filter((t) => t.playerId !== owner), record],
    }),
    true,
  );
  if (!quiet) {
    if (saved)
      toast.success(
        $t("equalizer.house.sleep.started", [nameOf(owner), minutes]),
      );
    else
      toast.warning(
        $t("equalizer.house.sleep.started_no_fade", [nameOf(owner)]),
      );
  }
  return { owner, endsAt };
}

/** Puts the volume back where the fade took it from. A timer that never began to fade left the
 *  volume alone, so a change by hand since then stays; the same goes for a speaker someone
 *  turned up, and one that is already louder than before. */
async function putBack(rec: SleepRecord, now = Date.now()) {
  const faded = fading(rec, now);
  await Promise.all(
    rec.rooms.map(async (r) => {
      const turnedUp = handsOn.has(r.playerId);
      planned.delete(r.playerId);
      handsOn.delete(r.playerId);
      const p = api.players[r.playerId];
      if (!faded || turnedUp || !p?.available) return;
      if ((p.volume_level ?? 0) >= r.before) return;
      try {
        await api.playerCommandVolumeSet(r.playerId, r.before);
      } catch {
        // the next start sets the volume anyway; nothing to stop for
      }
    }),
  );
}

const forget = (owner: string) =>
  sleepStore.update(
    (s) =>
      s.timers.some((t) => t.playerId === owner)
        ? { ...s, timers: s.timers.filter((t) => t.playerId !== owner) }
        : null,
    true,
  );

/** Takes the timer off the speaker (or its group) and puts the volume back. */
export async function stopSleep(playerId: string): Promise<boolean> {
  const owner = timerOwner(playerId, api.players);
  try {
    await api.clearSleepTimer(owner);
  } catch (err) {
    toast.error(
      $t("equalizer.house.sleep.stop_failed", [nameOf(owner), message(err)]),
    );
    return false;
  }
  const rec = sleepStore.state.value.timers.find((t) => t.playerId === owner);
  if (rec) {
    await putBack(rec);
    await forget(owner);
  }
  toast.success($t("equalizer.house.sleep.stopped", [nameOf(owner)]));
  return true;
}

/** Forgets the records of timers that are over for these speakers, without touching the volume:
 *  for a caller that is about to set the volume itself, so a late put-back cannot undo it. */
export async function dropOverTimers(playerIds: string[]): Promise<void> {
  const now = Date.now();
  const owners = new Set(playerIds.map((id) => timerOwner(id, api.players)));
  const over = sleepStore.state.value.timers.filter(
    (t) =>
      (owners.has(t.playerId) ||
        t.rooms.some((r) => playerIds.includes(r.playerId))) &&
      ["restore", "drop"].includes(nextSleepStep(t, api.players, now).kind),
  );
  if (!over.length) return;
  for (const t of over) for (const r of t.rooms) planned.delete(r.playerId);
  const ids = new Set(over.map((t) => t.playerId));
  await sleepStore.update(
    (s) => ({ ...s, timers: s.timers.filter((t) => !ids.has(t.playerId)) }),
    true,
  );
}

let busy = false;
/** One look at every timer: fade, put back or forget. Exported for tests. */
export async function sleepTick(now = Date.now()): Promise<void> {
  if (busy || api.state.value !== ConnectionState.INITIALIZED) return;
  if (!store.currentUser) return;
  busy = true;
  try {
    for (const rec of sleepStore.state.value.timers) {
      const step = nextSleepStep(rec, api.players, now);
      if (step.kind === "fade") {
        for (const { playerId, volume } of step.volumes) {
          const p = api.players[playerId];
          if (!p?.available || handsOn.has(playerId)) continue;
          const current = p.volume_level ?? 0;
          const last = planned.get(playerId);
          if (last !== undefined && current > last + TAKEN_OVER_MARGIN) {
            handsOn.add(playerId);
            continue;
          }
          planned.set(playerId, volume);
          if (Math.round(current) === volume) continue;
          try {
            await api.playerCommandVolumeSet(playerId, volume);
          } catch {
            // tried again on the next tick
          }
        }
      } else if (step.kind === "restore") {
        await putBack(rec, now);
        await forget(rec.playerId);
      } else if (step.kind === "drop") {
        for (const r of rec.rooms) {
          planned.delete(r.playerId);
          handsOn.delete(r.playerId);
        }
        await forget(rec.playerId);
      }
    }
  } finally {
    busy = false;
  }
}

let timer: ReturnType<typeof setInterval> | null = null;
/** Starts carrying out the timers for as long as the app is open; a second call does nothing. */
export function startSleepRunner(): void {
  if (timer) return;
  timer = setInterval(() => void sleepTick(), TICK_MS);
  void sleepTick();
}

/** For tests. */
export function stopSleepRunner(): void {
  if (timer) clearInterval(timer);
  timer = null;
  planned.clear();
  handsOn.clear();
}
