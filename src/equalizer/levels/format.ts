// Decibels as a person reads them. Claude AI, 2026-12-20.
import { i18n } from "@/plugins/i18n";

const number = (v: number, digits: number) =>
  new Intl.NumberFormat(i18n.global.locale.value.replace("_", "-"), {
    maximumFractionDigits: digits,
  }).format(v);
/** "4.5 dB", without a sign. */
export const decibel = (v: number) => `${number(Math.abs(v), 1)} dB`;
/** "−4.5 dB", or "0 dB". */
export const turned = (v: number) =>
  v ? `\u2212${decibel(v)}` : `${number(0, 0)} dB`;
