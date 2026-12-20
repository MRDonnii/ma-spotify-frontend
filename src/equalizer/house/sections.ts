// The parts of the house page. Each feature folder has a section.ts that is found by itself, so
// a new part needs no change here. Claude AI, 2026-12-20.
import type { Component } from "vue";

export interface HouseSection {
  /** in the address: /house/<id> */
  id: string;
  /** order on the page, low first */
  order: number;
  /** i18n key of its title */
  title: string;
  icon: Component;
  component: () => Promise<{ default: Component }>;
  /** whether this user may see it; default yes */
  available?: () => boolean;
}

const found = import.meta.glob<HouseSection>("./*/section.ts", {
  eager: true,
  import: "section",
});

export const houseSections = (): HouseSection[] =>
  Object.values(found)
    .filter((s) => s.available?.() ?? true)
    .sort((a, b) => a.order - b.order);
