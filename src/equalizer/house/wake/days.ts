// Names of weekdays and a short summary of a wake-up's days, in the app's language.
// Claude AI, 2026-12-20.
import { $t, i18n } from "@/plugins/i18n";
import { WEEK } from "./wake";

const locale = () => String(i18n.global.locale.value).replace("_", "-");
const WEEKDAYS = [1, 2, 3, 4, 5];

/** 0 is Sunday, as in Date.getDay(). */
export const dayName = (day: number, weekday: "short" | "long") =>
  new Date(Date.UTC(1970, 0, 4 + day)).toLocaleDateString(locale(), {
    weekday,
    timeZone: "UTC",
  });

export function daysText(days: number[]): string {
  const set = new Set(days);
  if (!set.size) return $t("equalizer.house.wake.no_days");
  if (set.size === WEEK.length) return $t("equalizer.house.wake.every_day");
  if (set.size === WEEKDAYS.length && WEEKDAYS.every((d) => set.has(d)))
    return $t("equalizer.house.wake.weekdays");
  if (set.size === 2 && set.has(0) && set.has(6))
    return $t("equalizer.house.wake.weekends");
  return WEEK.filter((d) => set.has(d))
    .map((d) => dayName(d, "short"))
    .join(", ");
}
