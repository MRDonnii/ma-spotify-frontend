// The speaker check in Home Assistant: where the blueprint goes and an automation to paste, with
// a line per speaker to fill in. Claude AI, 2026-12-20.

/** Under blueprints/automation/ in Home Assistant's config folder. */
export const CHECK_BLUEPRINT_PATH = "music_assistant/speaker-check.yaml";
export const CHECK_DEFAULT_MINUTES = 10;

/** Paste-ready YAML for one automation that watches the given speakers. Home Assistant names
 *  its entities itself, so each speaker is a placeholder with its name as a comment. */
export function checkAutomationYaml(
  speakerNames: string[],
  title: string,
): string {
  const quote = (s: string) => JSON.stringify(s);
  const lines = speakerNames.length
    ? speakerNames.map(
        (name) =>
          `      - media_player.CHANGE_ME  # ${name.replace(/\s+/g, " ")}`,
      )
    : ["      - media_player.CHANGE_ME"];
  return [
    `alias: ${quote(title)}`,
    "use_blueprint:",
    `  path: ${CHECK_BLUEPRINT_PATH}`,
    "  input:",
    "    speakers:",
    ...lines,
    `    minutes: ${CHECK_DEFAULT_MINUTES}`,
    "    tell_when_back: true",
    "",
  ].join("\n");
}
