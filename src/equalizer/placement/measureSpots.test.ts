import { store } from "@/plugins/store";
import type { User } from "@/plugins/api/interfaces";
import { afterEach, describe, expect, it } from "vitest";
import { measureSpots } from "./measureSpots";
import { newPlacement } from "./placementData";
import { PLACEMENT_PREFERENCE_KEY } from "./usePlacements";

const before = store.currentUser;
afterEach(() => {
  store.currentUser = before;
});

describe("the places to measure", () => {
  it("are none without a drawn room", () => {
    store.currentUser = { preferences: {} } as unknown as User;
    expect(measureSpots("p", 5)).toBeNull();
  });
  it("come with a text each, and the first ones stay when more are asked for", () => {
    store.currentUser = {
      preferences: {
        [PLACEMENT_PREFERENCE_KEY]: {
          v: 1,
          players: { p: newPlacement({ id: "martinlogan-vista" }) },
        },
      },
    } as unknown as User;
    const all = measureSpots("p", 12)!;
    expect(all).toHaveLength(12);
    expect(all.every((s) => s.text && !s.text.includes("equalizer."))).toBe(
      true,
    );
    expect(measureSpots("p", 5)).toEqual(all.slice(0, 5));
  });
});
