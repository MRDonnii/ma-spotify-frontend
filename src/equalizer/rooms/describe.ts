// Dates and measurements in words. Claude AI, 2026-12-20.
import { $t, i18n } from "@/plugins/i18n";
import type { RoomMeasurement } from "./roomData";

export function formatDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString(
    String(i18n.global.locale.value).replace("_", "-"),
    { dateStyle: "medium", timeStyle: "short" },
  );
}

/** "iPhone · 3 positions · calibrated" */
export const measurementDetails = (m: RoomMeasurement) =>
  [
    m.device,
    m.positions === 1
      ? $t("equalizer.room.one_position")
      : $t("equalizer.measure.positions_count", [m.positions]),
    m.calibrated ? $t("equalizer.room.calibrated") : "",
  ]
    .filter(Boolean)
    .join(" · ");
