// A measuring point in words, so it can be found without the drawing. Claude AI, 2026-12-20.
import { $t } from "@/plugins/i18n";
import { allPlaces } from "./furniture";
import type { MicPoint } from "./micPlan";
import { placeName } from "./places";
import type { Placement } from "./placementData";
import { pt } from "./text";

const cm = (m: number) => Math.round(m * 100);

/** "Sofa, left place: in ear height, 105 cm up". */
export function micText(p: MicPoint, data: Placement): string {
  const key = p.textKey.split(".").slice(3).join(".");
  if (p.moved || key === "spread")
    return pt("mics.at", [cm(p.x), cm(p.y), cm(p.height)]);
  const text = $t(p.textKey, p.textArgs);
  const place = allPlaces(data.furniture).find((x) => x.id === p.seatId);
  if (!place || key.startsWith("around")) return text;
  const name = `${pt(`thing.${place.kind}`)}, ${placeName(place).toLowerCase()}`;
  return key === "main" || key === "seat"
    ? pt("mics.at_place", [name, cm(p.height)])
    : `${name}: ${text}`;
}
