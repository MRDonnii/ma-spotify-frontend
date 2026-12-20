// Bedtime on the house page: one tap starts the children's stories. Claude AI, 2026-12-20.
import { Bed } from "@lucide/vue";
import type { HouseSection } from "../sections";

export const section: HouseSection = {
  id: "bedtime",
  order: 25,
  title: "equalizer.house.bedtime.title",
  icon: Bed,
  component: () => import("./BedtimeSection.vue"),
};
