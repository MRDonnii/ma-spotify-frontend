// A scene as a Home Assistant script, so a dashboard button or a voice command can start it.
// It talks to Music Assistant through the rest_command evening mode set up (evening/homeassistant.ts)
// and addresses speakers by their Music Assistant id, so nothing has to be picked in Home
// Assistant. Claude AI, 2026-12-20.
import { $t } from "@/plugins/i18n";
import { presetKey, type Scene, type ScenesState } from "./data";
import type { ScenePlan } from "./run";

export { restCommand, SECRET_LINE } from "../../evening/homeassistant";

const text = (v: string) => JSON.stringify(v);
const list = (ids: string[]) => `[${ids.map(text).join(", ")}]`;
const COMMAND = "rest_command.music_assistant_command";

export interface ScriptFor {
  scene: Scene;
  /** the scene planned with every room present and nobody grouped (scriptPlan) */
  plan: ScenePlan;
  presets: ScenesState["presets"];
  nameOf: (playerId: string) => string;
  /** the script's alias, already translated */
  alias: string;
}

/** The plan a script follows: it cannot look at the players first, so every room is ungrouped
 *  (that does nothing to a room that is not grouped) and joined when the scene plays together. */
export function scriptPlan(
  scene: Scene,
  canGroup: (leader: string, member: string) => boolean,
): ScenePlan {
  const rooms = scene.rooms.map((r) => r.playerId);
  const leader = scene.together && rooms.length > 1 ? rooms[0] : null;
  const join = leader
    ? rooms.slice(1).filter((id) => canGroup(leader, id))
    : [];
  const alone = leader
    ? rooms.slice(1).filter((id) => !canGroup(leader, id))
    : [];
  return {
    rooms,
    missing: [],
    ungroup: rooms,
    leader,
    join,
    leave: [],
    alone,
    playOn: leader ? [leader, ...alone] : rooms,
    stop: [],
  };
}

function call(
  alias: string,
  command: string,
  args: Record<string, string>,
): string {
  const lines = Object.entries(args).map(([k, v]) => `          ${k}: ${v}`);
  return `  - alias: ${text(alias)}
    action: ${COMMAND}
    continue_on_error: true
    data:
      command: ${command}
      args:
${lines.join("\n")}
`;
}

/** A script to paste into Home Assistant's script editor (Edit in YAML). */
export function sceneScriptYaml(s: ScriptFor): string {
  const { scene, plan } = s;
  const steps: string[] = [];
  for (const id of plan.ungroup)
    steps.push(
      call(
        $t("equalizer.house.scenes.ha_step_ungroup", [s.nameOf(id)]),
        "players/cmd/ungroup",
        {
          player_id: text(id),
        },
      ),
    );
  if (plan.leader && plan.join.length)
    steps.push(
      call(
        $t("equalizer.house.scenes.ha_step_together", [s.nameOf(plan.leader)]),
        "players/cmd/set_members",
        {
          target_player: text(plan.leader),
          player_ids_to_add: list(plan.join),
        },
      ),
    );
  for (const r of scene.rooms)
    if (r.volume !== null)
      steps.push(
        call(
          $t("equalizer.house.scenes.ha_step_volume", [
            s.nameOf(r.playerId),
            r.volume,
          ]),
          "players/cmd/volume_set",
          {
            player_id: text(r.playerId),
            volume_level: String(r.volume),
          },
        ),
      );
  for (const r of scene.rooms) {
    const preset = r.version && s.presets[presetKey(r.playerId, r.version)];
    if (preset)
      steps.push(
        call(
          $t("equalizer.house.scenes.ha_step_sound", [s.nameOf(r.playerId)]),
          "config/players/dsp/apply_preset",
          {
            player_id: text(r.playerId),
            preset_id: text(preset),
          },
        ),
      );
  }
  if (scene.source)
    for (const id of plan.playOn)
      steps.push(
        call(
          $t("equalizer.house.scenes.ha_step_play", [
            s.nameOf(id),
            scene.source.name,
          ]),
          "player_queues/play_media",
          {
            queue_id: text(id),
            media: text(scene.source.uri),
            option: "replace",
            shuffle: String(scene.shuffle),
          },
        ),
      );
  if (scene.stopOthers)
    steps.push(`  - alias: ${text($t("equalizer.house.scenes.ha_step_look"))}
    action: ${COMMAND}
    data:
      command: players/all
      args: {}
    response_variable: all_players
  - alias: ${text($t("equalizer.house.scenes.ha_step_stop"))}
    repeat:
      for_each: >-
        {{ ((all_players.content if all_players.status == 200 else []) | list)
           | selectattr('playback_state', 'eq', 'playing')
           | rejectattr('player_id', 'in', scene_rooms)
           | selectattr('synced_to', 'none')
           | selectattr('active_group', 'none')
           | rejectattr('hide_in_ui')
           | map(attribute='player_id') | list }}
      sequence:
        - action: ${COMMAND}
          continue_on_error: true
          data:
            command: players/cmd/stop
            args:
              player_id: "{{ repeat.item }}"
`);
  return `alias: ${text(s.alias)}
description: ${text($t("equalizer.house.scenes.ha_description", [scene.name]))}
icon: mdi:play-box-multiple
mode: single
variables:
  scene_rooms: ${list(plan.rooms)}
sequence:
${steps.join("")}`;
}
