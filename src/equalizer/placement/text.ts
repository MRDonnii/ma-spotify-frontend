// The guide's own texts. Claude AI, 2026-12-20.
import { $t, i18n } from "@/plugins/i18n";
import type { LocalText } from "./catalogue";

/** A text of the guide by its key under equalizer.placement_guide. */
export const pt = (key: string, values: (string | number)[] = []): string =>
  $t(`equalizer.placement_guide.${key}`, values);

const locale = () => String(i18n.global.locale.value ?? i18n.global.locale);
export const isDanish = () => locale().startsWith("da");
/** A text of the catalogue, which has English and Danish. */
export const inLanguage = (text: LocalText): string =>
  isDanish() ? text.da : text.en;
/** Metres, as the language writes them. */
export const metres = (cm: number): string =>
  (cm / 100).toLocaleString(locale().replace("_", "-"), {
    minimumFractionDigits: 1,
    maximumFractionDigits: 2,
  });
