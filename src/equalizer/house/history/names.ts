// Rooms and times as the history and "Wrapped" show them. Claude AI, 2026-12-20.
import { api } from "@/plugins/api";
import { canonicalizeLocale, i18n, $t } from "@/plugins/i18n";
import { dayOf, parseDay } from "./timeline";

/** The room's name; a speaker that is gone or not known gets a plain text instead. */
export function roomName(queueId: string | null): string {
  if (!queueId) return $t("equalizer.house.history.room_unknown");
  return (
    api.players[queueId]?.name ||
    api.queues[queueId]?.display_name ||
    $t("equalizer.house.history.room_gone")
  );
}

const locale = () => canonicalizeLocale(String(i18n.global.locale.value));

/** "22:23" */
export const clock = (time: number) =>
  new Date(time * 1000).toLocaleTimeString(locale(), {
    hour: "2-digit",
    minute: "2-digit",
  });

/** "Today", "Yesterday" or "Friday 18 December" (with the year when it is another year). */
export function dayTitle(day: string, now = new Date()): string {
  const today = dayOf(now.getTime() / 1000);
  const yesterday = dayOf(now.getTime() / 1000 - 86400);
  if (day === today) return $t("equalizer.house.history.today");
  if (day === yesterday) return $t("equalizer.house.history.yesterday");
  const d = parseDay(day) ?? now;
  return d.toLocaleDateString(locale(), {
    weekday: "long",
    day: "numeric",
    month: "long",
    ...(d.getFullYear() !== now.getFullYear() ? { year: "numeric" } : {}),
  });
}
