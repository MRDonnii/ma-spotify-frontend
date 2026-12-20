// The guide's texts, English and Danish, next to the Equalizer's own. Claude AI, 2026-12-20.
import da from "./i18n/da.json";
import en from "./i18n/en.json";

interface MessageTarget {
  mergeLocaleMessage: (
    locale: string,
    message: Record<string, unknown>,
  ) => void;
}

export function applyPlacementMessages(target: MessageTarget) {
  target.mergeLocaleMessage("en", en);
  target.mergeLocaleMessage("da", da);
}
