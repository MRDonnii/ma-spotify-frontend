// The house page's part for waking up with music. Claude AI, 2026-12-20.
import { AlarmClock } from "@lucide/vue";
import type { HouseSection } from "../sections";

export const section: HouseSection = {
  id: "wake",
  order: 40,
  title: "equalizer.house.wake.title",
  icon: AlarmClock,
  component: () => import("./WakeView.vue"),
};
