// The house page's part for what has played. Claude AI, 2026-12-20.
import { History } from "@lucide/vue";
import type { HouseSection } from "../sections";

export const section: HouseSection = {
  id: "history",
  order: 70,
  title: "equalizer.house.history.title",
  icon: History,
  component: () => import("./HistoryView.vue"),
};
