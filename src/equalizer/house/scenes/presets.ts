// The DSP presets a scene needs in Home Assistant: one per room version it uses, holding exactly
// what putOn (rooms/applyRoom.ts) would give the speaker. Home Assistant applies a preset by its
// id. Claude AI, 2026-12-20.
import { api } from "@/plugins/api";
import type { DSPConfig } from "@/plugins/api/interfaces";
import { $t } from "@/plugins/i18n";
import { ensureFir, existingEqFilter, ownIrIds } from "../../applyEq";
import { withoutEvening } from "../../evening/layer";
import { eqFilter } from "../../maDsp";
import { versionModel } from "../../rooms/activeVersion";
import { belongsElsewhere } from "../../rooms/applyRoom";
import { composeDsp } from "../../rooms/chain";
import type { Room, RoomVersion } from "../../rooms/roomData";
import { presetKey, type Scene, type ScenesState } from "./data";
import { updateScenes } from "./store";

/** What the speaker plays with this version, as a preset: DSP on, the evening layer off. */
export async function versionDsp(
  playerId: string,
  version: RoomVersion,
  label: string,
): Promise<DSPConfig> {
  const model = { ...versionModel(version), enabled: true };
  if (belongsElsewhere(model, playerId))
    throw new Error($t("equalizer.house.scenes.version_elsewhere"));
  const [now, irs] = await Promise.all([
    api.getDSPConfig(playerId),
    api.getDSPIRs(true),
  ]);
  let eq = existingEqFilter(model, irs);
  let known = irs;
  if (!eq) {
    const fir = await ensureFir(model, label, irs);
    eq = eqFilter(model, fir.ref);
    known = fir.irs;
  }
  return {
    ...composeDsp(withoutEvening(now), eq, version.chain, ownIrIds(known)),
    enabled: true,
    preset_id: null,
  };
}

export const versionName = (v: RoomVersion) =>
  v.name || $t("equalizer.room.version", [v.n]);

/** The room versions the scene uses, that this user's rooms still have. */
export function versionsUsed(
  scene: Scene,
  rooms: Record<string, Room>,
): { playerId: string; version: RoomVersion }[] {
  return scene.rooms.flatMap((r) => {
    const version = r.version
      ? rooms[r.playerId]?.versions.find((v) => v.id === r.version)
      : undefined;
    return version ? [{ playerId: r.playerId, version }] : [];
  });
}

/** Makes the scene's presets, or brings the ones it has up to date, and keeps their ids.
 *  Throws with a message naming the room that failed. */
export async function makeScenePresets(
  scene: Scene,
  rooms: Record<string, Room>,
  known: ScenesState["presets"],
): Promise<void> {
  const have = new Set(
    (await api.getDSPPresets(true)).map((p) => p.preset_id).filter(Boolean),
  );
  const made: Record<string, string> = {};
  for (const { playerId, version } of versionsUsed(scene, rooms)) {
    const room =
      api.players[playerId]?.name ?? rooms[playerId]?.name ?? playerId;
    const key = presetKey(playerId, version.id);
    try {
      const saved = await api.saveDSPPreset({
        preset_id: have.has(known[key]) ? known[key] : null,
        name: $t("equalizer.house.scenes.preset_name", [
          versionName(version),
          room,
        ]),
        config: await versionDsp(playerId, version, room),
      });
      if (saved.preset_id) made[key] = saved.preset_id;
    } catch (err) {
      throw new Error(
        $t("equalizer.house.scenes.preset_failed", [
          room,
          (err as Error)?.message ?? String(err),
        ]),
      );
    }
  }
  if (!Object.keys(made).length) return;
  if (
    !(await updateScenes((s) => ({ ...s, presets: { ...s.presets, ...made } })))
  )
    throw new Error($t("equalizer.house.scenes.save_failed"));
}
