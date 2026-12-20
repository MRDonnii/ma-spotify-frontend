// The Equalizer's own texts, English and Danish, so they follow the module and not the
// locale files, which are synced from upstream. Claude AI, 2026-12-20.
import eveningDa from "./evening/i18n/da.json";
import eveningEn from "./evening/i18n/en.json";
import da from "./i18n/da.json";
import en from "./i18n/en.json";
import { applyPlacementMessages } from "./placement/messages";
import roomplanDa from "./roomplan/i18n/da.json";
import roomplanEn from "./roomplan/i18n/en.json";
import tasteDa from "./taste/i18n/da.json";
import tasteEn from "./taste/i18n/en.json";
import levelsDa from "./levels/i18n/da.json";
import levelsEn from "./levels/i18n/en.json";
import movesDa from "./moves/i18n/da.json";
import movesEn from "./moves/i18n/en.json";
import { applyHouseMessages } from "./house/messages";

interface MessageTarget {
  mergeLocaleMessage: (
    locale: string,
    message: Record<string, unknown>,
  ) => void;
}

export function applyEqualizerMessages(target: MessageTarget) {
  target.mergeLocaleMessage("en", en);
  target.mergeLocaleMessage("da", da);
  applyPlacementMessages(target);
  target.mergeLocaleMessage("en", roomplanEn);
  target.mergeLocaleMessage("da", roomplanDa);
  target.mergeLocaleMessage("en", eveningEn);
  target.mergeLocaleMessage("da", eveningDa);
  target.mergeLocaleMessage("en", tasteEn);
  target.mergeLocaleMessage("da", tasteDa);
  target.mergeLocaleMessage("en", levelsEn);
  target.mergeLocaleMessage("da", levelsDa);
  target.mergeLocaleMessage("en", movesEn);
  target.mergeLocaleMessage("da", movesDa);
  applyHouseMessages(target);
}
