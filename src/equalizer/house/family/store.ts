// The family's music in the user preference equalizer_family. Claude AI, 2026-12-21.
import { prefStore } from "../sleep/prefStore";
import {
  FAMILY_PREFERENCE_KEY,
  familyFromNewerApp,
  packFamily,
  readFamily,
} from "./data";

export const familyStore = prefStore({
  key: FAMILY_PREFERENCE_KEY,
  read: readFamily,
  pack: packFamily,
  fromNewerApp: familyFromNewerApp,
  newerText: "equalizer.house.family.newer",
  failedText: "equalizer.house.family.save_failed",
});
