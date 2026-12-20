import { describe, expect, it } from "vitest";
import {
  moveHandle,
  nudgeHandle,
  seatHandle,
  speakerHandles,
  thingHandles,
} from "./handles";
import {
  newPlacement,
  tidy,
  withRoomSize,
  withRoomStart,
  type Placement,
} from "./placementData";
import { resolveSpeaker } from "./resolve";

const vista = resolveSpeaker({ id: "martinlogan-vista" })!;
const living = () =>
  withRoomStart(newPlacement({ id: "martinlogan-vista" }), "living");
const handle = (p: Placement, id: string) =>
  [...speakerHandles(p, vista, 0.5), ...thingHandles(p), seatHandle(p)].find(
    (h) => h.id === id,
  )!;

describe("moving things in the drawing", () => {
  it("moves the other speaker along as a mirror image, or not", () => {
    const p = living();
    const to = { x: 1.2, y: 1 };
    const both = tidy(moveHandle(p, handle(p, "speaker-0"), to));
    expect(both.layout.speakers.map((s) => s.x)).toEqual([120, 300]);
    const one = moveHandle(
      { ...p, mirrored: false },
      handle(p, "speaker-0"),
      to,
    );
    expect(one.layout.speakers[1]).toEqual(p.layout.speakers[1]);
  });

  it("turns a speaker to where its handle is", () => {
    const p = living();
    const left = p.layout.speakers[0];
    const inwards = { x: left.x / 100 + 0.5, y: left.y / 100 + 0.5 };
    const turned = moveHandle(p, handle(p, "turn-0"), inwards);
    expect(turned.layout.speakers.map((s) => s.toe)).toEqual([45, 45]);
    const more = nudgeHandle(turned, handle(turned, "turn-1"), -5, 0);
    expect(more.layout.speakers[1].toe).toBe(50);
  });

  it("puts the seat in the sofa when it is let go there", () => {
    const p = living();
    expect(p.mainPlace).toBeDefined();
    const free = tidy(moveHandle(p, handle(p, "seat"), { x: 1, y: 2 }, true));
    expect(free.mainPlace).toBeUndefined();
    const back = tidy(
      moveHandle(free, handle(free, "seat"), { x: 2.2, y: 4.1 }, true),
    );
    expect(back.mainPlace).toBe(p.mainPlace);
  });

  it("takes the main seat along with the sofa", () => {
    const p = living();
    const sofa = p.furniture.find((f) => f.kind === "sofa")!;
    const moved = tidy(
      moveHandle(p, handle(p, sofa.id), { x: sofa.x, y: sofa.y - 0.5 }),
    );
    expect(moved.layout.seat.y).toBeCloseTo(p.layout.seat.y - 50, 0);
  });

  it("keeps what stands against the far walls there when the room grows", () => {
    const p = withRoomStart(
      newPlacement({ id: "martinlogan-vista" }),
      "bedroom",
    );
    const { width, length } = p.layout.room;
    const big = withRoomSize(p, { width: width + 100, length: length + 50 });
    const bed = (x: Placement) => x.furniture.find((f) => f.kind === "bed")!;
    expect(bed(big).y).toBeCloseTo(bed(p).y + 0.5);
    const [a, b] = big.layout.speakers;
    expect(a.x).toBeCloseTo(width + 100 - b.x);
  });
});
