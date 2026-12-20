// The house page's part for the highest volume per room. Claude AI, 2026-12-20.
import { Gauge } from "@lucide/vue";
import type { HouseSection } from "../sections";

export const section: HouseSection = {
  id: "limits",
  order: 50,
  title: "equalizer.house.limits.title",
  icon: Gauge,
  component: () => import("./LimitsView.vue"),
};
