// Starting, ending and carrying out a sleep timer. Music Assistant's own sleep timer stops the
// music, so that happens on time even with no page open. The slow fade before it and putting the
// volume back afterwards are done by any open page of the app that has started this runner,
// from the record in equalizer_sleep; Home Assistant can do all of it instead
// (homeassistant/sleep-timer.yaml). Claude AI, 2026-12-20 / updated 2026-12-25.
import { api, ConnectionState } from "@/plugins/api";
import { $t } from "@/plugins/i18n";
import { store } from "@/plugins/store";
import { watch } from "vue";
import { toast } from "vue-sonner";
import { sleepStore } from "./store";
import {
  fadeMinutes,
  fading,
  MAX_STALE_MS,
  nextSleepStep,
  roomsToFade,
  TAKEN_OVER_MARGIN,
  timerOwner,
  type SleepRecord,
  type SleepRoom,
} from "./timer";

const TICK_MS = 5000;
const RESTORE_LEVEL_TOLERANCE = 2;
const message = (err: unknown) => (err as Error)?.message ?? String(err);
const nameOf = (id: string) => api.players[id]?.name ?? id;

/** what this page last set per speaker (and what it was right before), to see a hand on the volume */
const planned = new Map<string, { set: number; from: number }>();
/** speakers someone adjusted during the fade: left alone until the end */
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
  const found = sleepStore.state.value.timers.find((t) => t.playerId === owner);
  const old =
    found && nextSleepStep(found, api.players, now).kind === "fade"
      ? found
      : undefined;
  const rooms: SleepRoom[] = roomsToFade(owner, api.players).map((r) => {
    if (volume !== null) return { playerId: r.playerId, before: volume };
    const prev = old?.rooms.find((o) => o.playerId === r.playerId);
    return prev
      ? {
          playerId: r.playerId,
          before: prev.before,
          ...(prev.lastSet !== undefined ? { lastSet: prev.lastSet } : {}),
        }
      : r;
  });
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

/** Puts the volume back where the fade took it from, only on speakers the fade actually turned
 *  down and whose volume still sits at that faded level. Returns true when every faded speaker
 *  was handled (or skipped on purpose), false when an offline faded speaker still awaits restore. */
async function putBack(rec: SleepRecord, now = Date.now()): Promise<boolean> {
  if (now - rec.endsAt > MAX_STALE_MS) return true;
  const faded = fading(rec, now);
  let waitingForOffline = false;
  await Promise.all(
    rec.rooms.map(async (r) => {
      const manual = handsOn.has(r.playerId) || r.takenOver === true;
      const lastSet = planned.get(r.playerId)?.set ?? r.lastSet;
      if (!faded || manual || lastSet === undefined) {
        planned.delete(r.playerId);
        handsOn.delete(r.playerId);
        return;
      }
      const p = api.players[r.playerId];
      if (!p?.available) {
        waitingForOffline = true;
        return;
      }
      planned.delete(r.playerId);
      handsOn.delete(r.playerId);
      const current = p.volume_level ?? 0;
      if (current >= r.before) return;
      if (Math.abs(current - lastSet) > RESTORE_LEVEL_TOLERANCE) return;
      try {
        await api.playerCommandVolumeSet(r.playerId, r.before);
      } catch {
        // the next start sets the volume anyway; nothing to stop for
      }
    }),
  );
  return !waitingForOffline;
}

const forget = (owner: string) =>
  sleepStore.update(
    (s) =>
      s.timers.some((t) => t.playerId === owner)
        ? { ...s, timers: s.timers.filter((t) => t.playerId !== owner) }
        : null,
    true,
  );

function persistRoomPatch(
  owner: string,
  patches: Map<string, Partial<SleepRoom>>,
): Promise<boolean> {
  if (!patches.size) return Promise.resolve(true);
  return sleepStore.update((s) => {
    const found = s.timers.find((t) => t.playerId === owner);
    if (!found) return null;
    return {
      ...s,
      timers: s.timers.map((t) =>
        t.playerId !== owner
          ? t
          : {
              ...t,
              rooms: t.rooms.map((r) =>
                patches.has(r.playerId)
                  ? { ...r, ...patches.get(r.playerId) }
                  : r,
              ),
            },
      ),
    };
  }, true);
}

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

/** Forgets the records of timers that are over (or running, when `includeActive` is true) for
 *  these speakers, without touching the volume. */
export async function dropOverTimers(
  playerIds: string[],
  includeActive = false,
): Promise<void> {
  const now = Date.now();
  const owners = new Set(playerIds.map((id) => timerOwner(id, api.players)));
  const over = sleepStore.state.value.timers.filter(
    (t) =>
      (owners.has(t.playerId) ||
        t.rooms.some((r) => playerIds.includes(r.playerId))) &&
      (includeActive ||
        ["restore", "drop"].includes(nextSleepStep(t, api.players, now).kind)),
  );
  if (!over.length) return;
  if (includeActive) {
    await Promise.all(
      over.map((t) => api.clearSleepTimer(t.playerId).catch(() => undefined)),
    );
  }
  for (const t of over) {
    for (const r of t.rooms) {
      planned.delete(r.playerId);
      handsOn.delete(r.playerId);
    }
  }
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
        const patches = new Map<string, Partial<SleepRoom>>();
        for (const { playerId, volume } of step.volumes) {
          const p = api.players[playerId];
          const room = rec.rooms.find((r) => r.playerId === playerId);
          if (!p?.available || handsOn.has(playerId) || room?.takenOver)
            continue;
          const current = p.volume_level ?? 0;
          const last = planned.get(playerId);
          const expected = last?.set ?? room?.lastSet;
          if (
            expected !== undefined &&
            Math.abs(Math.round(current) - expected) >= TAKEN_OVER_MARGIN &&
            (last === undefined ||
              Math.round(current) !== Math.round(last.from))
          ) {
            handsOn.add(playerId);
            patches.set(playerId, { takenOver: true });
            continue;
          }
          planned.set(playerId, { set: volume, from: current });
          if (room?.lastSet !== volume) {
            patches.set(playerId, { lastSet: volume });
          }
          if (Math.round(current) === volume) continue;
          try {
            await api.playerCommandVolumeSet(playerId, volume);
          } catch {
            // tried again on the next tick
          }
        }
        if (patches.size) await persistRoomPatch(rec.playerId, patches);
      } else if (step.kind === "restore") {
        const allDone = await putBack(rec, now);
        if (allDone) await forget(rec.playerId);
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

let watchingActive = false;
/** Starts the runner automatically whenever the signed-in user has active sleep timers. */
export function watchSleepTimers(): void {
  if (watchingActive) return;
  watchingActive = true;
  watch(
    () => sleepStore.state.value.timers.length,
    (count) => {
      if (count > 0) startSleepRunner();
    },
    { immediate: true },
  );
}

/** For tests. */
export function stopSleepRunner(): void {
  if (timer) clearInterval(timer);
  timer = null;
  planned.clear();
  handsOn.clear();
}
