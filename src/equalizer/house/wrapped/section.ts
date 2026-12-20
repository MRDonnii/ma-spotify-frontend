// The house page's part for "Wrapped": the period's music in big cards. Claude AI, 2026-12-20.
import { Sparkles } from "@lucide/vue";
import type { HouseSection } from "../sections";

export const section: HouseSection = {
  id: "wrapped",
  order: 80,
  title: "equalizer.house.wrapped.title",
  icon: Sparkles,
  component: () => import("./WrappedView.vue"),
};
