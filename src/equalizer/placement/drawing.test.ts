import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import { micPlan } from "./micPlan";
import { newPlacement, withRoomStart } from "./placementData";
import { measure } from "./layout";
import { resolveSpeaker } from "./resolve";
import RoomDrawing from "./RoomDrawing.vue";

const placement = withRoomStart(
  newPlacement({ id: "martinlogan-vista" }),
  "living",
);
const { plan, points } = micPlan(placement, 5);
const base = {
  plan,
  scale: 80,
  pad: 10,
  speakerSize: { width: 0.27, depth: 0.43 },
};

describe("the drawing", () => {
  it("shows where you are, what is done and what is left", () => {
    const text = mount(RoomDrawing, {
      props: { ...base, points, current: 2, done: [0, 1] },
    });
    // the two that are done have a tick for their number
    expect(text.findAll("text").map((t) => t.text())).toEqual(["3", "4", "5"]);
    expect(text.findAll(".fill-emerald-600")).toHaveLength(2);
  });

  it("writes one number for two speakers that measure the same", () => {
    const s = resolveSpeaker(placement.speaker)!;
    const numbers = (focus: "rear" | null) =>
      mount(RoomDrawing, {
        props: { ...base, measures: measure(placement.layout, s), focus },
      })
        .findAll("text")
        .map((t) => t.text());
    expect(numbers(null)).toHaveLength(4);
    expect(numbers("rear")).toEqual(["25 cm"]);
  });
});
