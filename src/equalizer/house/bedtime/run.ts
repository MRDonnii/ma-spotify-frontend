// Starting bedtime: the rooms are put together and set to the volume by the scenes' own steps
// (never the sound: evening mode and the rooms' EQ stay as they are), then tonight's choice
// plays, for the user it plays as (playas.ts), and the sleep timer starts. Claude AI, 2026-12-20.
import { api } from "@/plugins/api";
import { QueueOption, type Player } from "@/plugins/api/interfaces";
import { emptyScene, type Scene } from "../scenes/data";
import { planScene, runScene, type ScenePlan } from "../scenes/run";
import { dropOverTimers, startSleep } from "../sleep/run";
import { playRequest, trackFrom, type Bedtime } from "./data";
import type { NewStart } from "./nightlyApi";

/** The setup as a scene without music or sound, for the scenes' grouping and volume steps. */
export function bedtimeScene(b: Bedtime): Scene {
  return {
    ...emptyScene(b.name),
    id: b.id,
    rooms: b.rooms.map((playerId) => ({
      playerId,
      volume: b.volume,
      version: null,
    })),
    together: b.rooms.length > 1,
  };
}

export const planBedtime = (b: Bedtime, players: Record<string, Player>) =>
  planScene(bedtimeScene(b), players);

export interface BedtimeResult {
  /** rooms that failed, by id */
  failed: string[];
  /** when the sleep timer ends (ms), or null without one */
  endsAt: number | null;
  /** the track a "continue" choice was at before it started again, to keep */
  lastTrack: string | null;
  /** what "something new each night" started with, to keep */
  started: string | null;
}

const message = (err: unknown) => (err as Error)?.message ?? String(err);

/** Plays in a room; with `user`, for that user, so their own music account streams. */
export function playFor(
  queueId: string,
  uri: string | string[],
  option: QueueOption,
  user: string | null,
  extra: { shuffle?: boolean; start_item?: string } = {},
): Promise<void> {
  if (!user)
    return api.playMedia(uri, option, {
      queue_id: queueId,
      ...extra,
      suppressGlobalError: true,
    });
  return api.sendCommand(
    "player_queues/play_media",
    { queue_id: queueId, media: uri, option, ...extra, user },
    { suppressGlobalError: true },
  );
}

/** Carries out a setup with choice `index`, played for `user` (null: the signed-in user), with
 *  tonight's start of "something new each night" (`fresh`); one room that fails never stops the
 *  others. */
export async function runBedtime(
  b: Bedtime,
  index: number,
  plan: ScenePlan,
  nameOf: (playerId: string) => string,
  user: string | null = null,
  fresh: NewStart | null = null,
): Promise<BedtimeResult> {
  const choice = b.choices[index];
  if (!choice) throw new Error("no choice");
  // a record of an earlier night's timer must not put its old volume back over the new one
  await dropOverTimers(plan.rooms).catch(() => undefined);
  const run = await runScene(bedtimeScene(b), plan, {
    rooms: {},
    canChangeSound: false,
    nameOf,
  });
  const failed = new Set(
    Object.entries(run)
      .filter(([, r]) => r.state === "failed")
      .map(([id]) => id),
  );
  const errors: string[] = [];
  let lastTrack: string | null = null;
  let started: string | null = null;
  const playOn = plan.playOn.filter((id) => !failed.has(id));
  await Promise.all(
    playOn.map(async (id) => {
      // the room's own queue still holds what it played last, also when stopped
      const current = api.queues[id]?.current_item;
      lastTrack ??= trackFrom(choice, current);
      const start = fresh?.start ?? null;
      const play = (s: string | null) => {
        const req = playRequest(choice, current, s);
        return playFor(id, req.uri, QueueOption.REPLACE, user, {
          shuffle: req.shuffle,
          start_item: req.startItem,
        });
      };
      let used = start;
      try {
        // a start Music Assistant does not find plays nothing: then it plays as without one
        await play(start).catch((err: unknown) => {
          if (!start) throw err;
          used = null;
          return play(null);
        });
        started ??= used;
      } catch (err) {
        failed.add(id);
        errors.push(message(err));
        return;
      }
      // the top of the list after its end, so a late start still goes on; it only adds to
      // what plays already, so a failure here leaves tonight's story playing
      if (used && fresh?.wrap.length)
        await playFor(id, fresh.wrap, QueueOption.ADD, user).catch(
          (err: unknown) => errors.push(message(err)),
        );
    }),
  );
  let endsAt: number | null = null;
  if (b.minutes)
    for (const id of playOn.filter((x) => !failed.has(x))) {
      const started = await startSleep(id, b.minutes, {
        quiet: true,
        volume: b.volume,
      });
      if (started) endsAt = started.endsAt;
    }
  return { failed: [...failed], endsAt, lastTrack, started };
}
