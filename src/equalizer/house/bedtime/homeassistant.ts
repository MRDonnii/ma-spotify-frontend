// A bedtime setup as a Home Assistant script, so a dashboard button or a voice command starts it.
// Like the scenes' scripts it talks to Music Assistant through the rest_command evening mode
// sets up and names speakers by their Music Assistant id. Tonight's choice is picked in the
// script: the one asked for (field "story"), or in turn by the date, or at random; "something
// new each night" plays shuffled there, as the script cannot know what was started. A setup that plays as a user
// sends Music Assistant's argument `user`, which the token's user may only send with the scope
// users.impersonate (an administrator). Claude AI, 2026-12-20.
import { $t } from "@/plugins/i18n";
import { scriptPlan } from "../scenes/homeassistant";
import { bedtimeScene } from "./run";
import { playRequest, type Bedtime } from "./data";

export { restCommand, SECRET_LINE } from "../scenes/homeassistant";

const text = (v: string) => JSON.stringify(v);
const list = (ids: string[]) => `[${ids.map(text).join(", ")}]`;
const COMMAND = "rest_command.music_assistant_command";

function call(alias: string, command: string, args: Record<string, string>) {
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

export interface BedtimeScriptFor {
  setup: Bedtime;
  canGroup: (leader: string, member: string) => boolean;
  nameOf: (playerId: string) => string;
  /** the script's alias, already translated */
  alias: string;
  /** the Music Assistant user it plays as; null for the token's own user */
  user?: string | null;
}

/** A script to paste into Home Assistant's script editor (Edit in YAML). */
export function bedtimeScriptYaml(s: BedtimeScriptFor): string {
  const b = s.setup;
  const plan = scriptPlan(bedtimeScene(b), s.canGroup);
  const steps: string[] = [];
  for (const id of plan.ungroup)
    steps.push(
      call(
        $t("equalizer.house.scenes.ha_step_ungroup", [s.nameOf(id)]),
        "players/cmd/ungroup",
        { player_id: text(id) },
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
  if (b.volume !== null)
    for (const id of plan.rooms)
      steps.push(
        call(
          $t("equalizer.house.scenes.ha_step_volume", [s.nameOf(id), b.volume]),
          "players/cmd/volume_set",
          { player_id: text(id), volume_level: String(b.volume) },
        ),
      );
  for (const id of plan.playOn) {
    steps.push(
      call(
        $t("equalizer.house.bedtime.ha_step_play", [s.nameOf(id)]),
        "player_queues/play_media",
        {
          queue_id: text(id),
          media: '"{{ choice.uri }}"',
          option: "replace",
          shuffle: '"{{ choice.shuffle | default(none) }}"',
          start_item: '"{{ choice.start_item | default(none) }}"',
          ...(s.user ? { user: text(s.user) } : {}),
        },
      ),
    );
    if (b.minutes)
      steps.push(
        call(
          $t("equalizer.house.bedtime.ha_step_sleep", [
            s.nameOf(id),
            b.minutes,
          ]),
          "players/sleep_timer/set",
          { player_id: text(id), seconds: String(b.minutes * 60) },
        ),
      );
  }
  const choices = b.choices.map((c) => {
    const req = playRequest({ ...c, lastTrack: null }, null);
    const parts = [`uri: ${text(req.uri)}`];
    if (req.shuffle !== undefined) parts.push(`shuffle: ${req.shuffle}`);
    if (req.startItem) parts.push(`start_item: ${text(req.startItem)}`);
    return `    - { ${parts.join(", ")} }  # ${c.name.replace(/[\r\n]/g, " ")}`;
  });
  const n = b.choices.length;
  // the script remembers nothing: in turn by the date, or a random one that may repeat
  const otherwise = {
    first: "0",
    rotate: `(now().date().toordinal() % ${n})`,
    random: `(range(${n}) | random)`,
  }[n > 1 ? b.order : "first"];
  const pick = `{{ (story | int(0) - 1) if (story | int(0)) in range(1, ${n + 1}) else ${otherwise} }}`;
  return `alias: ${text(s.alias)}
description: ${text($t("equalizer.house.bedtime.ha_description", [b.name]))}
icon: mdi:weather-night
mode: single
fields:
  story:
    name: ${text($t("equalizer.house.bedtime.ha_field"))}
    description: ${text($t("equalizer.house.bedtime.ha_field_help", [n]))}
    required: false
    selector:
      number: { min: 1, max: ${Math.max(1, n)}, mode: box }
variables:
  choices:
${choices.join("\n")}
  index: "${pick}"
  choice: "{{ choices[index | int(0)] }}"
sequence:
${steps.join("")}`;
}
