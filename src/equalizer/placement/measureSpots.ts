// Where to hold the microphone in the room that is drawn for a player, for the measuring page.
// Claude AI, 2026-12-20.
import type { Spot } from "../measure/positions";
import { micPlan } from "./micPlan";
import { micText } from "./micText";
import { savedPlacement } from "./usePlacements";

/** Null without a drawn room. Any first part of the list is a good set, so one can stop early. */
export function measureSpots(playerId: string, count: number): Spot[] | null {
  const saved = savedPlacement(playerId);
  if (!saved) return null;
  return micPlan(saved, count).points.map((p) => ({
    x: p.x,
    y: p.y,
    height: p.height,
    text: micText(p, saved),
  }));
}
