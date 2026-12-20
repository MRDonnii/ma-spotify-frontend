// What a place to sit is called: "Sofa, left place". Claude AI, 2026-12-20.
import type { Place } from "./furniture";
import { pt } from "./text";

export function placeName(p: Pick<Place, "index" | "count" | "kind">): string {
  if (p.count === 1) return pt("place.only");
  // the places around a table have no left and right
  if (p.kind === "diningTable") return pt("place.number", [p.index + 1]);
  if (p.index === 0) return pt("place.left");
  if (p.index === p.count - 1) return pt("place.right");
  return p.count === 3 ? pt("place.middle") : pt("place.number", [p.index + 1]);
}
