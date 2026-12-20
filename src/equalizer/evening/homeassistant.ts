// What Home Assistant needs to run the plan: the command that reaches Music Assistant, and an
// automation made from the blueprint, filled in for one speaker. Claude AI, 2026-12-20.
import type { EveningSound } from "./layer";
import type { Plan } from "./schedule";
import type { PresetIds } from "./state";

/** Where the guide says the blueprint is put. */
export const BLUEPRINT_PATH = "music_assistant/evening-mode.yaml";
const DAY_CODES = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const FULL_VOLUME = 100;

/** For configuration.yaml; the token itself goes into secrets.yaml. */
export const restCommand = (serverUrl: string) => `rest_command:
  music_assistant_command:
    url: "${serverUrl.replace(/\/+$/, "")}/api"
    method: post
    content_type: "application/json"
    headers:
      authorization: !secret music_assistant_token
    payload: "{{ {'message_id': 'home-assistant', 'command': command, 'args': args} | to_json }}"
`;
export const SECRET_LINE =
  'music_assistant_token: "Bearer PASTE_YOUR_TOKEN_HERE"\n';

export interface AutomationFor {
  name: string;
  playerId: string;
  presets: PresetIds;
  plan: Plan | null;
  sound: EveningSound;
  /** the speaker's own volume limit */
  normalVolume: number;
}

const text = (v: string) => JSON.stringify(v);

/** An automation to paste into Home Assistant's YAML editor. The two entities are chosen in
 *  Home Assistant, as their names are not known here. */
export function automationYaml(a: AutomationFor): string {
  const { plan } = a;
  const days = plan?.days ?? [0, 1, 2, 3, 4, 5, 6];
  return `alias: ${text(a.name)}
use_blueprint:
  path: ${BLUEPRINT_PATH}
  input:
    player: media_player.CHANGE_ME
    evening_switch: input_boolean.CHANGE_ME
    player_id: ${text(a.playerId)}
    normal_preset: ${text(a.presets.normal)}
    evening_preset: ${text(a.presets.evening)}
    evening_at: "${plan?.from ?? "22:00"}:00"
    normal_at: "${plan?.to ?? "07:00"}:00"
    days: [${[...days]
      .sort()
      .map((d) => DAY_CODES[d])
      .join(", ")}]
    wait_for_silence: ${plan?.playing === "wait"}
    evening_volume: ${a.sound.maxVolume ?? FULL_VOLUME}
    normal_volume: ${a.normalVolume}
`;
}
