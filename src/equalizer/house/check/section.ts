// The speaker check, the last part of the house page. Claude AI, 2026-12-20.
import { Stethoscope } from "@lucide/vue";
import type { HouseSection } from "../sections";

export const section: HouseSection = {
  id: "check",
  order: 60,
  title: "equalizer.house.check.title",
  icon: Stethoscope,
  component: () => import("./CheckView.vue"),
};
