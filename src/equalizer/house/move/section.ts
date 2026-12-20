// Moving the music on the house page. Claude AI, 2026-12-20.
import { MoveRight } from "@lucide/vue";
import type { HouseSection } from "../sections";

export const section: HouseSection = {
  id: "move",
  order: 30,
  title: "equalizer.house.move.title",
  icon: MoveRight,
  component: () => import("./MoveSection.vue"),
};
