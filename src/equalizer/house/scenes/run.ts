// Running a scene: what has to happen first (plan), and doing it room by room, so one room that
// fails never stops the others. Order: ungroup, group, volume, sound, play, stop the others.
// Claude AI, 2026-12-20.
import { canPlayAudio, isBuiltinPlayer } from "@/helpers/players";
import { api } from "@/plugins/api";
import {
  PlaybackState,
  QueueOption,
  type Player,
} from "@/plugins/api/interfaces";
import { isEvening } from "../../evening/layer";
import { activeEq, versionModel } from "../../rooms/activeVersion";
import { putOn } from "../../rooms/applyRoom";
import type { Room } from "../../rooms/roomData";
import { playingUser, someoneElse } from "../owner";
import { dropOverTimers } from "../sleep/run";
import type { Scene } from "./data";

export interface ScenePlan {
  /** the scene's rooms that can play now, in its order */
  rooms: string[];
  /** rooms that are gone or switched off */
  missing: string[];
  /** rooms to take out of the group they are in first */
  ungroup: string[];
  /** leads the group when the scene plays together */
  leader: string | null;
  /** rooms that join the leader (not those that follow it already) */
  join: string[];
  /** followers of the leader that are not in the scene */
  leave: string[];
  /** rooms that cannot play in sync with the leader: they play on their own */
  alone: string[];
  /** the queues the music is started on */
  playOn: string[];
  /** rooms outside the scene that play and are stopped */
  stop: string[];
}

const others = (p: Player) =>
  (p.group_members ?? []).filter((id) => id !== p.player_id);
const follows = (p: Player) => !!p.synced_to && p.synced_to !== p.player_id;
const isPlaying = (p: Player) => p.playback_state === PlaybackState.PLAYING;

/** The players a scene may use: they play sound, are switched on in Music Assistant and are
 *  shown; this device's own web player is left out, as it is a different one on every device. */
export const sceneCandidates = (players: Record<string, Player>): Player[] =>
  Object.values(players)
    .filter(
      (p) =>
        canPlayAudio(p) &&
        p.enabled !== false &&
        !p.hide_in_ui &&
        !isBuiltinPlayer(p),
    )
    .sort((a, b) => (a.name || "").localeCompare(b.name || ""));

/** What has to happen to play the scene, from the players as they are now. */
export function planScene(
  scene: Scene,
  players: Record<string, Player>,
): ScenePlan {
  const ids = scene.rooms.map((r) => r.playerId);
  const rooms = ids.filter((id) => players[id]?.available);
  const missing = ids.filter((id) => !players[id]?.available);
  const inScene = new Set(rooms);
  const lead = scene.together && rooms.length > 1 ? players[rooms[0]] : null;
  const canJoin = new Set(lead?.can_group_with ?? []);
  const members = lead ? rooms.slice(1).filter((id) => canJoin.has(id)) : [];
  const alone = lead ? rooms.slice(1).filter((id) => !canJoin.has(id)) : [];
  const joining = new Set(members);
  // a room that follows the leader already stays as it is
  const join = members.filter(
    (id) => players[id].synced_to !== lead?.player_id,
  );

  const ungroup = rooms.filter((id) => {
    const p = players[id];
    if (lead && id === lead.player_id) return follows(p) || !!p.active_group;
    if (follows(p))
      return !(joining.has(id) && p.synced_to === lead?.player_id);
    return others(p).length > 0 || !!p.active_group;
  });
  const leave = lead ? others(lead).filter((id) => !joining.has(id)) : [];
  const playOn = lead ? [lead.player_id, ...alone] : rooms;
  const stop = scene.stopOthers
    ? Object.values(players)
        .filter(
          (p) =>
            !inScene.has(p.player_id) &&
            canPlayAudio(p) &&
            !p.hide_in_ui &&
            !follows(p) &&
            !p.active_group &&
            isPlaying(p),
        )
        .map((p) => p.player_id)
    : [];
  return {
    rooms,
    missing,
    ungroup,
    leader: lead?.player_id ?? null,
    join,
    leave,
    alone,
    playOn,
    stop,
  };
}

/** Rooms of the plan where someone else plays now, with who. */
export function takeovers(
  plan: ScenePlan,
): { playerId: string; userId: string }[] {
  return [...plan.rooms, ...plan.stop].flatMap((id) => {
    const userId = playingUser(id);
    return userId && someoneElse(id) ? [{ playerId: id, userId }] : [];
  });
}

// ---------- carrying it out ----------
export type RoomState = "waiting" | "working" | "done" | "failed";
/** An i18n key under equalizer.house.scenes, with its values. */
export interface Note {
  key: string;
  args?: (string | number)[];
}
export interface RoomRun {
  state: RoomState;
  notes: Note[];
  error?: string;
}
export type SceneRun = Record<string, RoomRun>;

export interface RunOptions {
  /** the rooms' versions (the equalizer_rooms preference) */
  rooms: Record<string, Room>;
  /** whether this user may change the speakers' sound */
  canChangeSound: boolean;
  /** the room names, for the label of a speaker's impulse response */
  nameOf: (playerId: string) => string;
  /** called on every change */
  report?: (run: SceneRun) => void;
}

const message = (err: unknown) =>
  (err as Error)?.message ? (err as Error).message : String(err);
const DEFAULT_LIMIT = 100;

/** Carries out the scene; resolves when every room is done or failed. */
export async function runScene(
  scene: Scene,
  plan: ScenePlan,
  opts: RunOptions,
): Promise<SceneRun> {
  const run: SceneRun = {};
  const touched = [
    ...new Set([...scene.rooms.map((r) => r.playerId), ...plan.stop]),
  ];
  await dropOverTimers(touched, Boolean(scene.media)).catch(() => undefined);
  for (const id of touched) run[id] = { state: "waiting", notes: [] };
  const report = () => opts.report?.(structuredClone(run));
  const note = (id: string, key: string, args?: (string | number)[]) =>
    run[id]?.notes.push({ key, args });
  const fail = (id: string, err: unknown) => {
    if (!run[id]) return;
    run[id].state = "failed";
    run[id].error = run[id].error ?? message(err);
  };
  /** one step for one room; a room that failed earlier is left alone */
  const step = async (id: string, work: () => Promise<void>) => {
    if (run[id]?.state === "failed") return;
    if (run[id]) run[id].state = "working";
    report();
    try {
      await work();
    } catch (err) {
      fail(id, err);
    }
    report();
  };

  for (const id of plan.missing) {
    fail(id, "");
    note(id, "note_missing");
  }
  report();

  // 1 out of other groups
  await Promise.all(
    plan.ungroup.map((id) => step(id, () => api.playerCommandUnGroup(id))),
  );
  // 2 together
  if (plan.leader && (plan.join.length || plan.leave.length)) {
    const lead = plan.leader;
    const add = plan.join.filter((id) => run[id]?.state !== "failed");
    await step(lead, async () => {
      try {
        await api.playerCommandSetMembers(lead, add, plan.leave);
      } catch (err) {
        for (const id of add) {
          fail(id, err);
        }
        throw err;
      }
    });
  }
  for (const id of plan.alone) note(id, "note_alone");

  // 3 volume
  const volumes = scene.rooms.filter(
    (r) => r.volume !== null && plan.rooms.includes(r.playerId),
  );
  await Promise.all(
    volumes.map((r) =>
      step(r.playerId, async () => {
        const volume = r.volume as number;
        // Music Assistant counts the volume within the room's limit (max_volume), so it is
        // never over it.
        await api.playerCommandVolumeSet(r.playerId, volume);
      }),
    ),
  );

  // 4 sound
  const sounds = scene.rooms.filter(
    (r) => r.version && plan.rooms.includes(r.playerId),
  );
  for (const r of sounds) {
    if (!opts.canChangeSound) {
      note(r.playerId, "note_sound_not_allowed");
      continue;
    }
    await step(r.playerId, async () => {
      const room = opts.rooms[r.playerId];
      const version = room?.versions.find((v) => v.id === r.version);
      if (!room || !version) {
        note(r.playerId, "note_version_gone");
        return;
      }
      const [config, irs] = await Promise.all([
        api.getDSPConfig(r.playerId),
        api.getDSPIRs(true),
      ]);
      if (isEvening(config)) {
        note(r.playerId, "note_evening");
        return;
      }
      const active = activeEq(config, room, irs);
      if (active.kind === "version" && active.id === version.id && !active.off)
        return;
      await putOn(
        r.playerId,
        versionModel(version),
        version.chain,
        opts.nameOf(r.playerId),
      );
      note(r.playerId, "note_sound_set");
    });
  }

  // 5 play
  if (scene.source) {
    const source = scene.source;
    await Promise.all(
      plan.playOn.map((id) =>
        step(id, () =>
          api.playMedia(source.uri, QueueOption.REPLACE, {
            queue_id: id,
            shuffle: scene.shuffle,
            suppressGlobalError: true,
          }),
        ),
      ),
    );
  }

  // 6 stop the others
  await Promise.all(
    plan.stop.map((id) =>
      step(id, async () => {
        await api.playerCommandStop(id);
        note(id, "note_stopped");
      }),
    ),
  );

  for (const id of touched)
    if (run[id].state !== "failed") run[id].state = "done";
  report();
  return run;
}

/** The room limit as the user knows it, from the speaker's max_volume and evening mode's own
 *  record of a lower limit it set (see THE ONE VOLUME RULE in the house part's README). */
export function roomLimit(
  maxVolume: number | null,
  evening: { before: number; set: number } | undefined,
): number {
  const now = maxVolume ?? DEFAULT_LIMIT;
  return evening && evening.set === now ? evening.before : now;
}
