// The sleep timer on the house page. Claude AI, 2026-12-20.
import { Moon } from "@lucide/vue";
import type { HouseSection } from "../sections";

export const section: HouseSection = {
  id: "sleep",
  order: 27,
  title: "equalizer.house.sleep.title",
  icon: Moon,
  component: () => import("./SleepSection.vue"),
};
