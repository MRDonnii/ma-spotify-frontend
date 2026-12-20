// "Who plays where", the first part of the house page. Claude AI, 2026-12-20.
import { Users } from "@lucide/vue";
import type { HouseSection } from "../sections";

export const section: HouseSection = {
  id: "now",
  order: 10,
  title: "equalizer.house.who.title",
  icon: Users,
  component: () => import("./WhoView.vue"),
};
