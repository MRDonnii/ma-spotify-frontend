// Switching evening mode on a speaker, its volume limit, and the two DSP presets on the server
// that Home Assistant switches between. Claude AI, 2026-12-20.
import { api } from "@/plugins/api";
import { ApiCommandError } from "@/plugins/api/errors";
import {
  PlaybackState,
  PlayerFeature,
  PlayerType,
  type DSPConfig,
  type DSPConfigPreset,
  type Player,
} from "@/plugins/api/interfaces";
import { $t } from "@/plugins/i18n";
import { sameChain, saveDsp } from "../applyEq";
import { hasPendingDsp } from "../measure/session";
import { isBare } from "../rooms/chain";
import { leadsOthers } from "../speakers";
import { isTestSound } from "../taste/variants";
import {
  isEvening,
  isPaused,
  normalForPreset,
  withEvening,
  withoutEvening,
  type EveningSound,
} from "./layer";
import { soundFor, without, type PresetIds } from "./state";
import { eveningState, updateEvening } from "./store";

const MAX_VOLUME_KEY = "max_volume";
/** The server's word for a speaker it cannot set the volume of. */
const NO_VOLUME_CONTROL = "none";
const FULL_VOLUME = 100;

export const hasVolume = (player?: Player) =>
  !!player &&
  player.volume_control !== NO_VOLUME_CONTROL &&
  player.volume_level !== null;

/** The speakers whose sound is heard when `player` plays: it and the ones that play along
 *  with it, when each of them runs its own DSP. */
export function heardWith(player: Player): string[] {
  const along =
    leadsOthers(player) &&
    player.supported_features?.includes(PlayerFeature.MULTI_DEVICE_DSP)
      ? (player.group_members ?? []).filter((id) => api.players[id])
      : [];
  return [...new Set([player.player_id, ...along])];
}

export async function readEvening(playerId: string): Promise<boolean> {
  return isEvening(await api.getDSPConfig(playerId));
}

/** Whether the speaker plays the sound of a test that runs on some device. */
export const isTried = (config: DSPConfig) =>
  isPaused(config) || isTestSound(config);

// ---------- the volume limit: Music Assistant's own, so it holds whatever sets the volume ----------
// One rule: the room's limit always applies. In the evening, evening mode can set a lower one;
// then the lower of the two applies. When the evening ends, the room's limit applies again.
const MIN_VOLUME_KEY = "min_volume";

/** What Music Assistant has as the speaker's limit now (0-100, 100 when none is set). */
async function readMax(playerId: string): Promise<number> {
  const value = await api.getPlayerConfigValue(playerId, MAX_VOLUME_KEY);
  // no value is the default: no limit
  const raw = value === null || value === undefined ? NaN : Number(value);
  return Number.isFinite(raw) && raw >= 0
    ? Math.min(raw, FULL_VOLUME)
    : FULL_VOLUME;
}

export interface Limits {
  /** the room's own limit */
  room: number;
  /** the lower limit evening mode has set now, or null */
  evening: number | null;
}

/** The room's limit and, while it is lowered, the evening's. An evening limit counts only while
 *  Music Assistant still has it: one changed by hand since is the room's limit. */
export async function readLimits(playerId: string): Promise<Limits> {
  const now = await readMax(playerId);
  const known = eveningState.value.limits[playerId];
  return known && known.set === now
    ? { room: known.before, evening: known.set }
    : { room: now, evening: null };
}

/** The room's own limit, also while evening mode has lowered it. */
export const roomLimit = async (playerId: string): Promise<number> =>
  (await readLimits(playerId)).room;

/** Whether a limit can be set on the player: it controls its volume and is no group. */
export const canLimit = (player?: Player) =>
  hasVolume(player) && player?.type !== PlayerType.GROUP;

/** Sets the room's limit. While evening mode has a lower one, that stays (it goes when the
 *  room's is lower), and the room's limit comes back when the evening ends. */
export async function setRoomLimit(
  playerId: string,
  value: number,
): Promise<void> {
  if (!canLimit(api.players[playerId]))
    throw new Error($t("equalizer.evening.limit_no_volume"));
  const room = Math.round(Math.max(0, Math.min(FULL_VOLUME, value)));
  const lowest = Number(
    (await api.getPlayerConfigValue(playerId, MIN_VOLUME_KEY)) ?? 0,
  );
  if (Number.isFinite(lowest) && lowest > room)
    throw new Error($t("equalizer.evening.limit_below_min", [lowest]));
  const now = await readMax(playerId);
  let write = room;
  const known = eveningState.value.limits[playerId];
  // the evening's limit: the one it holds now, or the one it would set in evening mode
  const evening =
    known && known.set === now
      ? known.set
      : (await readEvening(playerId).catch(() => false))
        ? soundFor(eveningState.value, playerId).maxVolume
        : null;
  if (known || (evening !== null && evening < room)) {
    // the way back is saved before anything changes
    const saved = await updateEvening((s) => {
      const held = s.limits[playerId];
      const set = held && held.set === now ? held.set : evening;
      if (set === null || set >= room) {
        if (!held) return null;
        // the evening's limit is no lower than the room's any more
        write = room;
        return { ...s, limits: without(s.limits, playerId) };
      }
      write = set;
      return {
        ...s,
        limits: { ...s.limits, [playerId]: { before: room, set } },
      };
    });
    if (!saved) throw new Error($t("equalizer.evening.save_failed"));
  }
  if (write === now) return;
  try {
    await api.savePlayerConfig(playerId, { [MAX_VOLUME_KEY]: write });
  } catch (err) {
    // Music Assistant refuses a limit below the speaker's lowest volume
    if (err instanceof ApiCommandError && /minimum volume/i.test(err.message))
      throw new Error($t("equalizer.evening.limit_below_min", [lowest]));
    throw err;
  }
}

async function setLimit(playerId: string, sound: EveningSound) {
  const max = sound.maxVolume;
  if (max === null || !hasVolume(api.players[playerId])) return;
  const now = await readMax(playerId);
  const known = eveningState.value.limits[playerId];
  const before = known && known.set === now ? known.before : now;
  // evening mode only ever lowers it
  if (before <= max) return;
  // the way back is saved before anything changes
  const saved = await updateEvening((s) => ({
    ...s,
    limits: { ...s.limits, [playerId]: { before, set: max } },
  }));
  if (saved && now !== max)
    await api.savePlayerConfig(playerId, { [MAX_VOLUME_KEY]: max });
}

/** The room's own limit again. Its volume stays where it is: it never jumps up. */
export async function liftLimit(playerId: string): Promise<void> {
  const limit = eveningState.value.limits[playerId];
  if (!limit) return;
  const now = await api.getPlayerConfigValue(playerId, MAX_VOLUME_KEY);
  // one changed by hand since is left alone
  if (now === null || Number(now) === limit.set)
    await api.savePlayerConfig(playerId, { [MAX_VOLUME_KEY]: limit.before });
  await updateEvening((s) => ({ ...s, limits: without(s.limits, playerId) }));
}

// ---------- on and off ----------
/** The preset the normal sound came from: the server forgets it when the DSP changes. */
async function presetOf(normal: DSPConfig): Promise<string | null> {
  if (!normal.filters.length) return null;
  const on = { ...normal, enabled: true };
  const own = new Set(
    Object.values(eveningState.value.presets).flatMap((p) => [
      p.normal,
      p.evening,
    ]),
  );
  const found = (await api.getDSPPresets(true)).find(
    (p) =>
      p.preset_id &&
      !own.has(p.preset_id) &&
      sameChain({ ...p.config, enabled: true }, on),
  );
  return found?.preset_id ?? null;
}

/** Switches one speaker. One that plays restarts its music; one that is as wanted already is
 *  left alone. Fails when the speaker did not take it, and it then has what it had. */
export async function switchEvening(
  playerId: string,
  evening: boolean,
): Promise<void> {
  // the sound that is put back after a measurement or a comparison would undo it
  if (hasPendingDsp()) throw new Error($t("equalizer.evening.measuring"));
  const config = await api.getDSPConfig(playerId);
  const sound = soundFor(eveningState.value, playerId);
  const normal = withoutEvening(config);
  const next = evening ? withEvening(normal, sound) : normal;
  if (isEvening(config) !== evening || !sameChain(next, config)) {
    const ids = eveningState.value.presets[playerId];
    const preset_id = evening
      ? (ids?.evening ?? null)
      : ids && normal.enabled
        ? ids.normal
        : await presetOf(normal).catch(() => null);
    await saveDsp(playerId, { ...next, preset_id }, config);
  }
  if (evening) await setLimit(playerId, sound);
  else await liftLimit(playerId);
}

/** Switches by hand: that counts until the next planned change. */
export async function switchByHand(playerIds: string[], evening: boolean) {
  const results = await Promise.allSettled(
    playerIds.map((id) => switchEvening(id, evening)),
  );
  const now = Date.now();
  await updateEvening((s) => ({
    ...s,
    done: {
      ...s.done,
      ...Object.fromEntries(
        playerIds
          .filter((_, i) => results[i].status === "fulfilled")
          .map((id) => [id, now]),
      ),
    },
  }));
  const failed = results.find((r) => r.status === "rejected");
  if (failed) throw failed.reason;
}

// ---------- the music's short break ----------
const SETTLE_MS = 1200;
const RESTART_TIMEOUT_MS = 10_000;
const POLL_MS = 150;
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
export const isPlaying = (playerId: string) =>
  api.players[playerId]?.playback_state === PlaybackState.PLAYING;

/** Runs a change and waits until the music that it interrupted is back. */
export async function withBreak(
  playerId: string,
  change: () => Promise<void>,
): Promise<void> {
  const played = isPlaying(playerId);
  await change();
  if (!played) return;
  await wait(SETTLE_MS);
  const until = Date.now() + RESTART_TIMEOUT_MS;
  while (!isPlaying(playerId) && Date.now() < until) await wait(POLL_MS);
}

// ---------- the presets for Home Assistant ----------
const presetPair = (config: DSPConfig, sound: EveningSound) => ({
  normal: normalForPreset(config),
  evening: withEvening(config, sound),
});

export const findPresets = (
  presets: DSPConfigPreset[],
  ids?: PresetIds,
): { normal?: DSPConfigPreset; evening?: DSPConfigPreset } => ({
  normal: presets.find((p) => p.preset_id === ids?.normal),
  evening: presets.find((p) => p.preset_id === ids?.evening),
});

/** Makes a speaker's two presets, or brings the ones it has up to date. */
export async function makePresets(playerId: string): Promise<void> {
  const name = api.players[playerId]?.name ?? playerId;
  const config = await api.getDSPConfig(playerId);
  const pair = presetPair(config, soundFor(eveningState.value, playerId));
  const have = findPresets(
    await api.getDSPPresets(true),
    eveningState.value.presets[playerId],
  );
  const save = async (key: "normal" | "evening") =>
    (
      await api.saveDSPPreset({
        preset_id: have[key]?.preset_id ?? null,
        name: $t(`equalizer.evening.preset_${key}`, [name]),
        config: pair[key],
      })
    ).preset_id ?? "";
  const ids = { normal: await save("normal"), evening: await save("evening") };
  if (
    !(await updateEvening((s) => ({
      ...s,
      presets: { ...s.presets, [playerId]: ids },
    })))
  )
    throw new Error($t("equalizer.evening.save_failed"));
}

export type Kept = "same" | "updated" | "later" | "missing" | "none";

/** Keeps the presets in step with what the speaker plays. "later": its sound looks switched
 *  off for a moment, as while it is measured, perhaps from another device. */
export async function keepPresets(
  playerId: string,
  sure = false,
): Promise<Kept> {
  const ids = eveningState.value.presets[playerId];
  if (!ids) return "none";
  if (hasPendingDsp()) return "later";
  const config = await api.getDSPConfig(playerId);
  if (!sure && isTried(config)) return "later";
  const have = findPresets(await api.getDSPPresets(true), ids);
  const { normal, evening } = have;
  if (!normal || !evening) return "missing";
  if (!sure && isBare(withoutEvening(config)) && !isBare(normal.config))
    return "later";
  const pair = presetPair(config, soundFor(eveningState.value, playerId));
  let kept: Kept = "same";
  for (const [preset, config] of [
    [normal, pair.normal],
    [evening, pair.evening],
  ] as const) {
    if (sameChain(config, preset.config)) continue;
    await api.saveDSPPreset({ ...preset, config });
    kept = "updated";
  }
  return kept;
}

export async function removePresets(playerId: string): Promise<void> {
  const ids = eveningState.value.presets[playerId];
  if (!ids) return;
  const have = findPresets(await api.getDSPPresets(true), ids);
  for (const preset of [have.normal, have.evening])
    if (preset?.preset_id) await api.removeDSPPreset(preset.preset_id);
  await updateEvening((s) => ({ ...s, presets: without(s.presets, playerId) }));
}
