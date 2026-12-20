import { store } from "@/plugins/store";
import { afterEach, expect, it } from "vitest";
import { user } from "../../../tests/fixtures/user";
import { newPlacement } from "./placementData";
import { resolveSpeaker } from "./resolve";
import { PLACEMENT_PREFERENCE_KEY } from "./usePlacements";
import { wallFacts } from "./wallFacts";

const speaker = { id: "martinlogan-vista" };
const draw = (spots: [number, number][]) => {
  const p = newPlacement(speaker);
  p.layout.room = { ...p.layout.room, width: 500, length: 600 };
  p.layout.speakers = p.layout.speakers.map((s, i) => ({
    ...s,
    x: spots[i][0],
    y: spots[i][1],
  }));
  store.currentUser = user({
    preferences: { [PLACEMENT_PREFERENCE_KEY]: { v: 1, players: { p } } },
  });
};
afterEach(() => {
  store.currentUser = undefined;
});

it("tells how far the walls are, and only what holds for both speakers", () => {
  expect(wallFacts("p")).toBeNull();
  const depth = resolveSpeaker(speaker)!.depth;
  draw([
    [120, 100],
    [380, 100],
  ]);
  expect(wallFacts("p")).toEqual({ behindCm: 100 + depth / 2, sideCm: 120 });
  draw([
    [60, 100],
    [380, 100],
  ]);
  expect(wallFacts("p")?.sideCm).toBeUndefined();
});
