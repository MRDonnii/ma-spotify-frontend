// Room scenes on the house page. Claude AI, 2026-12-20.
import { Clapperboard } from "@lucide/vue";
import type { HouseSection } from "../sections";

export const section: HouseSection = {
  id: "scenes",
  order: 20,
  title: "equalizer.house.scenes.title",
  icon: Clapperboard,
  component: () => import("./ScenesSection.vue"),
};
