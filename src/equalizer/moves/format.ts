// Figures in words, in the user's own way of writing numbers. Claude AI, 2026-12-20.
import { $t, i18n } from "@/plugins/i18n";
import type { BassFigures } from "./score";
import type { Reason } from "./verdict";

/** The bass may differ this much from the rest without being worth a word. */
const LEVEL_FITS_DB = 3;

const locale = () => String(i18n.global.locale.value).replace("_", "-");
const decimal = (v: number) =>
  v.toLocaleString(locale(), {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
/** "+8", "−11" */
const signed = (v: number) =>
  `${v > 0 ? "+" : v <= -0.5 ? "−" : ""}${Math.abs(Math.round(v))}`;

export function levelText(level: number): string {
  const db = Math.round(Math.abs(level));
  if (db < LEVEL_FITS_DB) return $t("equalizer.moves.level_fit");
  return level < 0
    ? $t("equalizer.moves.level_weak", [db])
    : $t("equalizer.moves.level_strong", [db]);
}

export const figureRows = (f: BassFigures) => [
  {
    key: "uneven",
    label: $t("equalizer.moves.uneven"),
    text: $t("equalizer.moves.uneven_value", [decimal(f.uneven)]),
  },
  {
    key: "dip",
    label: $t("equalizer.moves.dip"),
    text: $t("equalizer.moves.at", [signed(f.dip.db), Math.round(f.dip.freq)]),
  },
  {
    key: "peak",
    label: $t("equalizer.moves.peak"),
    text: $t("equalizer.moves.at", [
      signed(f.peak.db),
      Math.round(f.peak.freq),
    ]),
  },
  {
    key: "level",
    label: $t("equalizer.moves.level"),
    text: levelText(f.level),
  },
];

export function reasonText({ kind, freq = 0, from, to }: Reason): string {
  const hz = Math.round(freq);
  switch (kind) {
    case "dip":
      return $t("equalizer.moves.reason_dip", [hz, signed(to), signed(from)]);
    case "even":
      return $t("equalizer.moves.reason_even", [decimal(to), decimal(from)]);
    case "fuller":
      return $t("equalizer.moves.reason_fuller", [
        Math.round(Math.abs(to - from)),
      ]);
    case "calmer":
      return $t("equalizer.moves.reason_calmer", [
        Math.round(Math.abs(to - from)),
      ]);
    case "peak":
      return $t("equalizer.moves.reason_peak", [hz, signed(to), signed(from)]);
    case "but_peak":
      return $t("equalizer.moves.reason_but_peak", [hz, signed(to)]);
    case "but_weaker":
      return $t("equalizer.moves.reason_but_weaker", [
        Math.round(Math.abs(to - from)),
      ]);
  }
}
