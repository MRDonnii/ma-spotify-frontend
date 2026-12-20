// The bedtime setups in the user preference equalizer_bedtime. Claude AI, 2026-12-20.
import { prefStore } from "../sleep/prefStore";
import {
  BEDTIME_PREFERENCE_KEY,
  bedtimeFromNewerApp,
  packBedtime,
  readBedtime,
} from "./data";

export const bedtimeStore = prefStore({
  key: BEDTIME_PREFERENCE_KEY,
  read: readBedtime,
  pack: packBedtime,
  fromNewerApp: bedtimeFromNewerApp,
  newerText: "equalizer.house.bedtime.newer",
  failedText: "equalizer.house.bedtime.save_failed",
});
