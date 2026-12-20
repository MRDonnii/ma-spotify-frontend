import { describe, expect, it } from "vitest";
import { blockedBy, allAdvice, roomAdvice } from "./advice";
import { roomSound } from "./combine";
import type { Decay } from "./decay";
import {
  crossing,
  distance,
  insideRoom,
  roomWalls,
  floorArea,
  frontOf,
} from "./geometry";
import { planFromPlacement } from "./fromPlacement";
import { firstReflections, mirrorPoint } from "./reflections";
import { surfaceVerdict } from "./surfaces";
import { randomPlan } from "./testRooms";
import {
  FURNITURE_SIZE,
  type Furniture,
  type FurnitureKind,
  type RoomPlan,
  type Surfaces,
} from "./types";

const thing = (
  kind: FurnitureKind,
  x: number,
  y: number,
  rotation = 0,
  id: string = kind,
): Furniture => ({ id, kind, x, y, rotation, ...FURNITURE_SIZE[kind] });
const HARD: Surfaces = { floor: "wood", walls: "plaster", ceiling: "plaster" };
const UNKNOWN: Surfaces = {
  floor: "unknown",
  walls: "unknown",
  ceiling: "unknown",
};
/** 5 x 5 m, speakers at the top, the seat in free space looking at them. */
const plan = (over: Partial<RoomPlan> = {}, surfaces = HARD): RoomPlan => ({
  room: { width: 5, depth: 5, height: 2.5, openings: [], surfaces },
  furniture: [],
  speakers: [
    { id: "l", x: 1.5, y: 0.8, rotation: -20 },
    { id: "r", x: 3.5, y: 0.8, rotation: 20 },
  ],
  seats: [{ id: "me", x: 2.5, y: 3.6, priority: 1 }],
  use: "chair",
  ...over,
});
const kinds = (p: RoomPlan) => allAdvice(p).map((a) => a.kind);
const PLANS = Array.from({ length: 400 }, (_, i) => randomPlan(i + 5000));

describe("the surfaces", () => {
  const verdict = (s: Surfaces, furniture: Furniture[] = []) =>
    surfaceVerdict({ surfaces: s, furniture });
  it("sort ordinary rooms as one would oneself", () => {
    expect(verdict(HARD).hardness).toBe("hard");
    expect(verdict(HARD, [thing("sofa", 2, 2)]).hardness).toBe("hard");
    expect(
      verdict(HARD, [
        thing("sofa", 2, 2),
        thing("rug", 2, 3),
        thing("curtains", 1, 0.1),
      ]).hardness,
    ).toBe("mixed");
    expect(
      verdict({ ...HARD, floor: "carpet" }, [
        thing("cornerSofa", 2, 2),
        thing("curtains", 1, 0.1),
        thing("curtains", 3, 0.1, 0, "c2"),
      ]).hardness,
    ).toBe("soft");
  });

  it("say so when too little is known, and are sure when it makes no difference", () => {
    expect(verdict(UNKNOWN)).toMatchObject({ hardness: null, sure: false });
    expect(verdict({ ...HARD, walls: "unknown" })).toMatchObject({
      hardness: "hard",
      sure: true,
      unknown: ["walls"],
    });
    expect(verdict({ ...HARD, floor: "unknown" }).sure).toBe(false);
    expect(verdict(HARD).sure).toBe(true);
  });

  it("never get harder from something soft", () => {
    const order = ["hard", "mixed", "soft"];
    for (const p of PLANS) {
      const at = (furniture: Furniture[]) =>
        surfaceVerdict({ surfaces: p.room.surfaces, room: p.room, furniture });
      const before = at(p.furniture);
      const after = at([...p.furniture, thing("rug", 1, 1, 0, "new")]);
      if (before.hardness && after.hardness)
        expect(order.indexOf(after.hardness)).toBeGreaterThanOrEqual(
          order.indexOf(before.hardness),
        );
    }
  });
});

describe("the first reflections", () => {
  it("have equal angles in and out, on the wall, in every random room", () => {
    let seen = 0;
    for (const p of PLANS)
      for (const wall of roomWalls(p.room))
        for (const s of p.speakers)
          for (const seat of p.seats) {
            const at = mirrorPoint(wall, s, seat);
            if (!at) continue;
            seen++;
            const { normal: n } = wall;
            const slant = (q: { x: number; y: number }) =>
              Math.abs((q.x - at.x) * n.x + (q.y - at.y) * n.y) /
              distance(q, at);
            expect(Math.abs(slant(s) - slant(seat))).toBeLessThan(1e-6);
            expect(
              insideRoom(p.room, {
                x: at.x + n.x * 1e-4,
                y: at.y + n.y * 1e-4,
              }),
            ).toBe(true);
          }
    expect(seen).toBeGreaterThan(1000);
  });

  it("are found on the side walls, not behind the speakers or the seat", () => {
    const p = plan();
    const walls = firstReflections(p, p.speakers, p.seats[0]).map(
      (r) => r.wall,
    );
    expect(new Set(walls)).toEqual(new Set(["left", "right"]));
  });

  it("do not count where a bookcase stands, a door is, or the wall is dampened", () => {
    const p = plan();
    const { at } = firstReflections(p, p.speakers, p.seats[0]).find(
      (r) => r.wall === "left",
    )!;
    const left = (q: RoomPlan) =>
      firstReflections(q, q.speakers, q.seats[0]).filter(
        (r) => r.wall === "left" && r.speakerId === "l",
      );
    expect(left(p)).toHaveLength(1);
    expect(
      left({ ...p, furniture: [thing("bookcase", 0.18, at.y, 270)] }),
    ).toHaveLength(0);
    const opening = (kind: "window" | "door" | "open") => ({
      ...p,
      room: {
        ...p.room,
        openings: [
          {
            id: "o",
            kind,
            wall: "left" as const,
            offset: at.y - 0.5,
            width: 1,
          },
        ],
      },
    });
    expect(left(opening("door"))).toHaveLength(0);
    expect(left(opening("open"))).toHaveLength(0);
    expect(left(opening("window"))[0].window).toBe(true);
    const soft = plan({}, { ...HARD, walls: "panels" });
    expect(left(soft)).toHaveLength(0);
  });
});

describe("the advice", () => {
  it("is at most three things, each once, the most useful first", () => {
    for (const p of PLANS) {
      const all = kinds(p);
      expect(new Set(all).size).toBe(all.length);
      expect(roomAdvice(p).length).toBeLessThanOrEqual(3);
      expect(roomAdvice(p).map((a) => a.kind)).toEqual(all.slice(0, 3));
      for (const a of allAdvice(p))
        if (a.at && a.kind !== "seat_at_wall" && !a.wall)
          expect(a.at.x >= 0 && a.at.x <= p.room.width).toBe(true);
    }
  });

  it("suggests a rug on a bare hard floor only", () => {
    expect(kinds(plan())).toContain("rug");
    expect(kinds(plan({}, { ...HARD, floor: "carpet" }))).not.toContain("rug");
    expect(kinds(plan({}, { ...HARD, floor: "unknown" }))).not.toContain("rug");
    const rug = { ...thing("rug", 2.5, 2.2), width: 3 };
    expect(kinds(plan({ furniture: [rug] }))).not.toContain("rug");
  });

  it("sees what blocks a speaker, and that the sound goes over low things", () => {
    const at = (f: Furniture) => {
      const p = plan({ furniture: [f] });
      return blockedBy(p, p.speakers[0], p.seats[0])?.kind;
    };
    expect(at(thing("bookcase", 2, 2.2))).toBe("bookcase");
    expect(at(thing("lowTable", 2, 2.2))).toBeUndefined();
    expect(at(thing("bookcase", 4.3, 2.2))).toBeUndefined();
    expect(kinds(plan({ furniture: [thing("bookcase", 2, 2.2)] }))[0]).toBe(
      "speaker_blocked",
    );
  });

  it("takes the corner that sticks into an L-shaped room for neither a corner nor a wall behind", () => {
    const p = plan({
      room: {
        ...plan().room,
        cutOut: { corner: "topRight", width: 2, depth: 2 },
      },
      speakers: [{ id: "s", x: 2.8, y: 2.2, rotation: 0 }],
    });
    expect(kinds(p)).not.toContain("speaker_in_corner");
    // the corner between the top wall and the cut-out is one
    const inner = { id: "s", x: 2.75, y: 0.25, rotation: 0 };
    expect(kinds({ ...p, speakers: [inner] })).toContain("speaker_in_corner");
    // beside the cut-out, with the whole other arm of the room behind it
    const beside = {
      ...p,
      speakers: [{ id: "s", x: 2.7, y: 4.5, rotation: 180 }],
      seats: [{ id: "me", x: 2.7, y: 1.8, priority: 1 }],
    };
    expect(kinds(beside)).not.toContain("seat_at_wall");
  });

  it("lets a speaker stand on top of a low bookcase", () => {
    const low = { ...thing("bookcase", 2.5, 0.2), height: 0.8 };
    const s = { id: "s", x: 2.5, y: 0.2, rotation: 0, height: 1 };
    const on = plan({ furniture: [low], speakers: [s] });
    expect(kinds(on)).not.toContain("speaker_in_bookcase");
    expect(kinds({ ...on, speakers: [{ ...s, height: 0.4 }] })).toContain(
      "speaker_in_bookcase",
    );
  });

  it("sees a corner, a bookcase and a seat against the wall behind it", () => {
    const corner = plan({
      speakers: [{ id: "s", x: 0.3, y: 0.3, rotation: -45 }],
    });
    expect(kinds(corner)).toContain("speaker_in_corner");
    const sub = plan({
      speakers: [{ id: "s", x: 0.3, y: 0.3, rotation: -45, role: "sub" }],
    });
    expect(kinds(sub)).not.toContain("speaker_in_corner");
    const shelf = plan({
      furniture: [thing("bookcase", 2.5, 0.2)],
      speakers: [{ id: "s", x: 2.5, y: 0.2, rotation: 0 }],
    });
    expect(kinds(shelf)).toContain("speaker_in_bookcase");
    const back = (y: number) =>
      plan({ seats: [{ id: "me", x: 2.5, y, priority: 1 }] });
    expect(kinds(back(4.7))).toContain("seat_at_wall");
    expect(kinds(back(3.6))).not.toContain("seat_at_wall");
  });
});

describe("what is said about the sound", () => {
  const decay = (seconds: number | null): Decay => ({
    bands: [],
    seconds,
    doubleSlope: false,
  });
  const CASES = [null, 0.15, 0.45, 1.4].flatMap((s) =>
    PLANS.slice(0, 60).map((p) => ({ s, p })),
  );

  it("never advises more softness in a dampened room, and is honest when it rings", () => {
    for (const { s, p } of CASES) {
      const surfaces = surfaceVerdict({
        surfaces: p.room.surfaces,
        room: p.room,
        furniture: p.furniture,
      });
      const r = roomSound({ decay: decay(s), surfaces, advice: allAdvice(p) });
      const keys = r.messages.map((m) => m.textKey.split(".sound.")[1]);
      if (r.word === "dampened")
        expect(r.advice.some((a) => a.dampens)).toBe(false);
      if (r.word === "rings") expect(keys).toContain("eq_cannot");
      if (r.word === "normal" || r.word === "dampened")
        expect(keys).not.toContain("eq_cannot");
      // the guess from the surfaces is never put next to a measurement
      if (r.word) expect(keys.some((k) => k.startsWith("looks."))).toBe(false);
      else expect(keys).toContain("not_measured");
      expect(keys.length).toBeGreaterThan(0);
      expect(r.advice.length).toBeLessThanOrEqual(3);
    }
  });

  it("writes the seconds as the language does", () => {
    const r = roomSound({ decay: decay(0.62), surfaces: null, locale: "da" });
    expect(r.messages[0].textArgs).toEqual(["0,6"]);
    expect(roomSound({ decay: null, surfaces: null }).messages).toEqual([]);
  });
});

describe("a drawing from the placement guide", () => {
  it("turns both speakers in towards the seat, in metres", () => {
    const p = planFromPlacement({
      room: { width: 420, length: 500 },
      speakers: [
        { x: 110, y: 60, toe: 20 },
        { x: 310, y: 60, toe: 20 },
      ],
      seat: { x: 210, y: 330 },
    });
    expect(p.room).toMatchObject({ width: 4.2, depth: 5, height: 2.5 });
    for (const s of p.speakers) {
      const front = frontOf(s.rotation);
      const d = distance(s, p.seats[0]);
      const towards =
        (front.x * (p.seats[0].x - s.x) + front.y * (p.seats[0].y - s.y)) / d;
      expect(towards).toBeGreaterThan(0.99);
    }
  });
});

describe("the geometry", () => {
  it("has walls all the way round, also with a corner missing", () => {
    for (const p of PLANS) {
      const walls = roomWalls(p.room);
      expect(walls).toHaveLength(p.room.cutOut ? 6 : 4);
      const round = walls.reduce((s, w) => s + distance(w.from, w.to), 0);
      expect(round).toBeCloseTo(2 * (p.room.width + p.room.depth));
      for (const w of walls) {
        const q = {
          x: (w.from.x + w.to.x) / 2,
          y: (w.from.y + w.to.y) / 2,
        };
        const { normal: n } = w;
        expect(
          insideRoom(p.room, { x: q.x + n.x * 0.01, y: q.y + n.y * 0.01 }),
        ).toBe(true);
        expect(
          insideRoom(p.room, { x: q.x - n.x * 0.01, y: q.y - n.y * 0.01 }),
        ).toBe(false);
      }
      expect(floorArea(p.room)).toBeGreaterThan(0);
    }
  });

  it("finds where a line goes through a rectangle", () => {
    const r = { x0: 1, y0: 1, x1: 2, y1: 2 };
    const hit = crossing(r, { x: 0, y: 1.5 }, { x: 4, y: 1.5 })!;
    expect(hit[0]).toBeCloseTo(0.25);
    expect(hit[1]).toBeCloseTo(0.5);
    expect(crossing(r, { x: 0, y: 0 }, { x: 4, y: 0.5 })).toBeNull();
  });
});
