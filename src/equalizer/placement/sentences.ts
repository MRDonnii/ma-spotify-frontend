// What the numbers say, in words. Claude AI, 2026-12-20.
import type { Measure, Status } from "./layout";
import { pt } from "./text";

/** Colour goes with an icon and a word, never alone. */
export const STATUS_CLASS: Record<Status, string> = {
  ok: "text-emerald-700 dark:text-emerald-400",
  near: "text-amber-700 dark:text-amber-400",
  off: "text-red-700 dark:text-red-400",
  free: "text-muted-foreground",
};

export const valueText = (m: Measure) =>
  m.unit === "deg" ? `${m.value}°` : `${m.value} cm`;

/** "Left speaker to the wall behind"; `both` when the two are alike. */
export function titleText(m: Measure, both = false): string {
  if (!m.side || m.key === "balance") return pt(`measure.${m.key}`);
  return pt(`measure.${m.key}_${both ? "both" : m.side}`);
}

/** What to do about it, or that it is fine. */
export function adviceText(m: Measure): string {
  if (m.key === "level") return pt("advice.level");
  if (m.status === "free") return pt(`advice.free`);
  if (m.status === "ok") {
    const ideal = m.range?.ideal;
    return ideal && ideal !== m.value && m.key !== "balance"
      ? pt("advice.ok_ideal", [m.unit === "deg" ? `${ideal}°` : `${ideal} cm`])
      : pt("advice.ok");
  }
  if (m.key === "balance") return pt(`advice.balance_${m.side}`, [m.value]);
  return pt(`advice.${m.key}_${m.change > 0 ? "more" : "less"}`, [
    Math.abs(m.change),
  ]);
}

export interface MeasureRow {
  id: string;
  measure: Measure;
  both: boolean;
}
/** One line for the two speakers when they measure the same. */
export function measureRows(measures: Measure[]): MeasureRow[] {
  const rows: MeasureRow[] = [];
  for (const m of measures) {
    const twin = rows.find(
      (r) =>
        r.measure.key === m.key &&
        m.key !== "balance" &&
        r.measure.side === "left" &&
        m.side === "right" &&
        r.measure.value === m.value &&
        r.measure.change === m.change,
    );
    if (twin) twin.both = true;
    else rows.push({ id: `${m.key}-${m.side}`, measure: m, both: false });
  }
  return rows;
}
