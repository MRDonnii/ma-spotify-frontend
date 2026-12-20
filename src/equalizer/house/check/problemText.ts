// A problem of the speaker check in words. Claude AI, 2026-12-20.
import { api } from "@/plugins/api";
import type { Player } from "@/plugins/api/interfaces";
import { $t } from "@/plugins/i18n";
import { agoText, groupedWith, lastSeen, type Problem } from "./problems";

const nameOf = (id: string | null) => (id && api.players[id]?.name) || id || "";

export function problemText(p: Problem, player: Player): string {
  if (p.kind === "grouped")
    return $t("equalizer.house.check.problem.grouped", [
      nameOf(groupedWith(player)),
    ]);
  if (p.kind === "unavailable") {
    const seen = lastSeen(player);
    const text = $t("equalizer.house.check.problem.unavailable");
    return seen
      ? `${text} ${$t("equalizer.house.check.last_seen", [agoText(seen)])}.`
      : text;
  }
  return $t(`equalizer.house.check.problem.${p.kind}`);
}

/** The players a speaker plays along with or leads, by name. */
export const playerNames = (ids: string[]) => ids.map(nameOf).join(", ");
