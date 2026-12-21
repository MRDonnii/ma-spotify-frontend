// The family's music on the house page: the children's own lists, likes and bedtime lists,
// played as them. Claude AI, 2026-12-21.
import { Users } from "@lucide/vue";
import type { HouseSection } from "../sections";

export const section: HouseSection = {
  id: "family",
  order: 26,
  title: "equalizer.house.family.title",
  icon: Users,
  component: () => import("./FamilySection.vue"),
};
