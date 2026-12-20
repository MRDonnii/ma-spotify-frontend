// The sleep timers this user started, in the user preference equalizer_sleep: what each room's
// volume was, so it can be faded and put back from any device. Claude AI, 2026-12-20.
import { prefStore } from "./prefStore";
import {
  packSleep,
  readSleep,
  SLEEP_PREFERENCE_KEY,
  sleepFromNewerApp,
} from "./timer";

export const sleepStore = prefStore({
  key: SLEEP_PREFERENCE_KEY,
  read: readSleep,
  pack: packSleep,
  fromNewerApp: sleepFromNewerApp,
  newerText: "equalizer.house.sleep.newer",
  failedText: "equalizer.house.sleep.save_failed",
});
