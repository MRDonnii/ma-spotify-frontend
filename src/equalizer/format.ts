// Numbers as the chosen language writes them. Claude AI, 2026-12-20.
import { canonicalizeLocale, i18n } from "@/plugins/i18n";

const inLanguage = (v: number, options: Intl.NumberFormatOptions) =>
  new Intl.NumberFormat(canonicalizeLocale(String(i18n.global.locale.value)), {
    useGrouping: false,
    ...options,
  }).format(v);

/** A number to read, not to calculate with; `signed` puts a + before what is above zero. */
export const num = (v: number, digits = 0, signed = false) =>
  inLanguage(v, {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
    signDisplay: signed ? "exceptZero" : "negative",
  });

export const formatFreq = (f: number) =>
  f >= 1000
    ? `${inLanguage(f / 1000, { maximumFractionDigits: f >= 10000 ? 1 : 2 })} kHz`
    : `${num(f)} Hz`;
