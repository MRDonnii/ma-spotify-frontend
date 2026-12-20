// How far a speaker stands from the walls, from the drawing. Claude AI, 2026-12-20.
import type { PlacementFacts } from "../moves/suggest";
import { resolveSpeaker } from "./resolve";
import { savedPlacement } from "./usePlacements";

/** Null when no room is drawn for this player. */
export function wallFacts(playerId: string): PlacementFacts | null {
  const saved = savedPlacement(playerId);
  const speaker = saved && resolveSpeaker(saved.speaker, saved.asPair);
  if (!speaker) return null;
  const { room, speakers } = saved.layout;
  // two speakers seldom stand alike: only what holds for both
  const same = (values: number[]) =>
    Math.max(...values) - Math.min(...values) <= ALIKE_CM
      ? values.reduce((s, v) => s + v, 0) / values.length
      : undefined;
  return {
    behindCm: same(speakers.map((s) => s.y + speaker.depth / 2)),
    sideCm: same(speakers.map((s) => Math.min(s.x, room.width - s.x))),
  };
}
const ALIKE_CM = 20;
