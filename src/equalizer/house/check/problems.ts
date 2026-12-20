// What is wrong with a speaker, and the one action that puts it right. Pure, so every case is
// tested with made-up players. Claude AI, 2026-12-20.
import { canonicalizeLocale, i18n } from "@/plugins/i18n";
import {
  PLAYER_CONTROL_NONE,
  type DSPConfig,
  type Player,
} from "@/plugins/api/interfaces";
import { groupNote, type GroupNote } from "../../speakers";

/** On the wire but not yet in the frontend's types: unix seconds. */
type Seen = Player & {
  last_seen?: number | null;
  unavailable_since?: number | null;
};

export type ProblemKind =
  | "disabled"
  | "unavailable"
  | "off"
  | "muted"
  | "grouped"
  | "dsp_group"
  | "volume_zero";
export type FixAction = "power" | "unmute" | "ungroup";

export interface Problem {
  kind: ProblemKind;
  /** the button that puts it right, when there is one */
  fix?: FixAction;
  /** for dsp_group: which of the group notes (i18n equalizer.group.<note>) */
  note?: Exclude<GroupNote, null>;
}

/** The speaker it plays along with, if any: a sync leader or a group player. */
export function groupedWith(player: Player): string | null {
  const id = player.synced_to || player.active_group;
  return id && id !== player.player_id ? id : null;
}

/** Everything that is wrong, the most important first; empty when all is well. `dsp` is the
 *  speaker's DSP once it is known. */
export function speakerProblems(
  player: Player,
  dsp?: DSPConfig | null,
): Problem[] {
  if (player.enabled === false) return [{ kind: "disabled" }];
  if (!player.available) return [{ kind: "unavailable" }];
  const found: Problem[] = [];
  if (player.powered === false && player.power_control !== PLAYER_CONTROL_NONE)
    found.push({ kind: "off", fix: "power" });
  if (player.volume_muted) found.push({ kind: "muted", fix: "unmute" });
  // Only a speaker that follows another can be taken out alone. On a member of a group player
  // "ungroup" ends the whole group's session (it stops the other rooms too), so no button.
  if (groupedWith(player))
    found.push({
      kind: "grouped",
      ...(player.synced_to && player.synced_to !== player.player_id
        ? { fix: "ungroup" as const }
        : {}),
    });
  const note = groupNote(player);
  if (note && dsp?.enabled) found.push({ kind: "dsp_group", note });
  if (
    !player.volume_muted &&
    player.volume_control !== PLAYER_CONTROL_NONE &&
    player.volume_level === 0
  )
    found.push({ kind: "volume_zero" });
  return found;
}

/** When Music Assistant last saw the speaker available, unix seconds; null when it does not say. */
export function lastSeen(player: Player): number | null {
  const seen = player as Seen;
  return seen.last_seen ?? seen.unavailable_since ?? null;
}

const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ["day", 86400],
  ["hour", 3600],
  ["minute", 60],
];

/** "3 hours ago" in the chosen language. */
export function agoText(seconds: number, now = Date.now() / 1000): string {
  const rtf = new Intl.RelativeTimeFormat(
    canonicalizeLocale(String(i18n.global.locale.value)),
    { numeric: "auto" },
  );
  const past = Math.max(0, now - seconds);
  for (const [unit, size] of UNITS)
    if (past >= size) return rtf.format(-Math.floor(past / size), unit);
  return rtf.format(0, "minute");
}
