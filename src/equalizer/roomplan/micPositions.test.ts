import { describe, expect, it } from "vitest";
import {
  distance,
  floorArea,
  insideRoom,
  isFree,
  onFurniture,
  toLocal,
  wallDistance,
} from "./geometry";
import { recommendCount } from "./micCount";
import { shortfall, type MicPosition } from "./micPlace";
import { generalMicSteps, suggestMicPositions } from "./micPositions";
import { facing, resolveSeats, seatsOf } from "./seats";
import { random, randomPlan } from "./testRooms";
import { FURNITURE_SIZE, type ListeningUse, type RoomPlan } from "./types";

const PLANS = Array.from({ length: 400 }, (_, i) => randomPlan(i));
const USES: ListeningUse[] = ["chair", "sofa", "several", "everywhere"];
const apart = (a: MicPosition, b: MicPosition) =>
  Math.hypot(distance(a, b), a.height - b.height);

/** A room with space around everything: a sofa that looks up at two speakers. */
function roomy(seed: number, use: ListeningUse): RoomPlan {
  const next = random(seed);
  const width = 5.5 + next() * 3;
  const depth = 5.5 + next() * 3;
  const sofa = {
    id: "sofa",
    kind: "sofa" as const,
    ...FURNITURE_SIZE.sofa,
    x: width / 2 + (next() - 0.5),
    y: depth - 1.6 - next() * 0.5,
    rotation: 180,
  };
  return {
    room: {
      width,
      depth,
      height: 2.5,
      openings: [],
      surfaces: { floor: "wood", walls: "plaster", ceiling: "plaster" },
    },
    furniture: [sofa],
    speakers: [
      { id: "l", x: width / 2 - 1.1, y: 0.6, rotation: -15 },
      { id: "r", x: width / 2 + 1.1, y: 0.6, rotation: 15 },
    ],
    seats: [],
    use,
  };
}

describe(
  "where to hold the microphone, in 400 random rooms",
  { timeout: 60_000 },
  () => {
    it("is always inside the room, never in a table or a bookcase, and as many as asked", () => {
      for (const plan of PLANS) {
        const all = suggestMicPositions({ ...plan, count: 12 });
        const { seats } = resolveSeats(plan);
        if (!seats.length) continue;
        expect(all.length).toBeGreaterThan(0);
        if (floorArea(plan.room) > 12) expect(all).toHaveLength(12);
        for (const p of all) {
          expect(insideRoom(plan.room, p)).toBe(true);
          expect(isFree(plan.room, plan.furniture, p)).toBe(true);
          for (const f of plan.furniture)
            if (["bookcase", "lowTable", "tvUnit"].includes(f.kind))
              expect(onFurniture(f, p)).toBe(false);
          expect(p.height).toBeGreaterThanOrEqual(0.5);
          expect(p.height).toBeLessThanOrEqual(plan.room.height - 0.2 + 1e-9);
        }
      }
    });

    it("starts at the main seat, and asking for more only adds to the end", () => {
      for (const plan of PLANS.slice(0, 150)) {
        const all = suggestMicPositions({ ...plan, count: 12 });
        for (const count of [1, 2, 3, 5, 8])
          expect(suggestMicPositions({ ...plan, count })).toEqual(
            all.slice(0, count),
          );
        const [main] = [...plan.seats].sort((a, b) => a.priority - b.priority);
        if (main && isFree(plan.room, plan.furniture, main)) {
          expect(all[0]).toMatchObject({
            x: main.x,
            y: main.y,
            seatId: main.id,
          });
        }
      }
    });

    it("stays close around the head it belongs to", () => {
      let near = 0;
      let total = 0;
      for (const plan of PLANS.filter((p) => p.use !== "everywhere")) {
        const { seats } = resolveSeats(plan);
        for (const p of suggestMicPositions({ ...plan, count: 12 }).slice(1)) {
          const d = distance(
            p,
            seats.find((s) => s.id === p.seatId)!,
          );
          expect(d).toBeLessThan(1.01);
          if (!p.textKey.includes("around.")) {
            expect(d).toBeLessThan(0.21);
            continue;
          }
          total++;
          if (d > 0.29 && d < 0.62) near++;
        }
      }
      expect(near / total).toBeGreaterThan(0.97);
    });
  },
);

describe("in rooms with space", { timeout: 60_000 }, () => {
  it("keeps clear of walls, speakers and the middle of the room", () => {
    for (const use of USES)
      for (let seed = 1; seed <= 40; seed++) {
        const plan = roomy(seed, use);
        const all = suggestMicPositions({ ...plan, count: 12 });
        expect(all).toHaveLength(12);
        for (const p of all.slice(1)) {
          expect(wallDistance(plan.room, p)).toBeGreaterThanOrEqual(0.495);
          for (const s of plan.speakers)
            expect(distance(s, p)).toBeGreaterThanOrEqual(0.995);
          expect(shortfall(plan, p)).toBeLessThan(0.005);
        }
      }
  });

  it("is uneven: apart, at different heights, and never three in line", () => {
    for (const use of USES)
      for (let seed = 1; seed <= 40; seed++) {
        const all = suggestMicPositions({ ...roomy(seed, use), count: 12 });
        for (let i = 0; i < all.length; i++)
          for (let j = i + 1; j < all.length; j++)
            expect(apart(all[i], all[j])).toBeGreaterThan(0.2);
        expect(
          new Set(all.slice(0, 5).map((p) => p.height.toFixed(2))).size,
        ).toBeGreaterThanOrEqual(3);
        for (const axis of ["x", "y"] as const)
          for (const p of all.slice(1))
            expect(
              all.slice(1).filter((q) => Math.abs(p[axis] - q[axis]) < 0.005)
                .length,
            ).toBeLessThan(3);
      }
  });

  it("has both sides of the head after three, and the whole sofa after five", () => {
    for (let seed = 1; seed <= 40; seed++) {
      const plan = roomy(seed, "sofa");
      const all = suggestMicPositions({ ...plan, count: 5 });
      const sideways = all.map((p) => toLocal(plan.furniture[0], p).x);
      expect(Math.sign(sideways[1])).toBe(-Math.sign(sideways[2]));
      expect(new Set(all.map((p) => p.seatId)).size).toBe(3);
      expect(Math.max(...sideways) - Math.min(...sideways)).toBeGreaterThan(1);
    }
  });

  it("reaches all over the room when that is where people listen", () => {
    for (let seed = 1; seed <= 20; seed++) {
      const plan = roomy(seed, "everywhere");
      const of = (use: ListeningUse) => {
        const all = suggestMicPositions({ ...plan, use, count: 7 });
        const ys = all.map((p) => p.y);
        return Math.max(...ys) - Math.min(...ys);
      };
      expect(of("everywhere")).toBeGreaterThan(plan.room.depth * 0.4);
      expect(of("everywhere")).toBeGreaterThan(of("sofa"));
    }
  });

  it("says left and right as someone in the seat sees it", () => {
    const plan = roomy(3, "chair");
    const seat = resolveSeats(plan).seats[0];
    // the sofa looks up the drawing, so its right is the drawing's right
    expect(facing(plan, seat).y).toBeCloseTo(-1);
    const all = suggestMicPositions({ ...plan, count: 12 });
    for (const p of all.slice(1)) {
      if (p.textKey.endsWith("right")) expect(p.x).toBeGreaterThan(seat.x);
      if (p.textKey.endsWith("left")) expect(p.x).toBeLessThan(seat.x);
      if (/around\.forward/.test(p.textKey)) expect(p.y).toBeLessThan(seat.y);
      if (/around\.back/.test(p.textKey)) expect(p.y).toBeGreaterThan(seat.y);
    }
  });
});

describe("the seats", () => {
  it("come from the furniture and lie on it, dining chairs beside the table", () => {
    for (const kind of ["sofa", "cornerSofa", "armchair", "bed"] as const)
      for (const rotation of [0, 37, 90, 180, 270]) {
        const f = {
          id: "f",
          kind,
          ...FURNITURE_SIZE[kind],
          x: 3,
          y: 3,
          rotation,
        };
        expect(seatsOf(f).length).toBeGreaterThan(0);
        for (const s of seatsOf(f)) expect(onFurniture(f, s)).toBe(true);
      }
    const table = {
      id: "t",
      kind: "diningTable" as const,
      ...FURNITURE_SIZE.diningTable,
      x: 3,
      y: 3,
      rotation: 30,
    };
    expect(seatsOf(table)).toHaveLength(6);
    for (const s of seatsOf(table))
      expect(onFurniture(table, s, 0.05)).toBe(false);
  });

  it("of a sofa do not take in the dining table", () => {
    const at = (kind: "sofa" | "diningTable", x: number, y: number) => ({
      id: kind,
      kind,
      ...FURNITURE_SIZE[kind],
      x,
      y,
      rotation: 0,
    });
    const plan = {
      ...roomy(1, "sofa"),
      seats: [],
      furniture: [at("diningTable", 1.5, 1.5), at("sofa", 4, 4)],
    };
    const from = (p: RoomPlan) =>
      new Set(resolveSeats(p).seats.map((s) => s.furnitureId));
    expect(from(plan)).toEqual(new Set(["sofa"]));
    expect(from({ ...plan, use: "several" }).size).toBe(2);
  });

  it("are guessed, and said to be, in an empty room", () => {
    const plan = { ...roomy(1, "sofa"), furniture: [] };
    const [first] = suggestMicPositions({ ...plan, count: 3 });
    expect(first.textKey).toContain("main_guessed");
  });
});

describe("how many", () => {
  const room = (width: number, depth: number) => ({
    ...roomy(1, "sofa").room,
    width,
    depth,
  });
  it("depends on who listens and how large the room is", () => {
    expect(recommendCount({ use: "chair" }).count).toBe(3);
    expect(recommendCount({ use: "chair", room: room(9, 9) }).count).toBe(3);
    expect(recommendCount({ use: "sofa", room: room(4, 5) }).count).toBe(5);
    expect(recommendCount({ use: "sofa", room: room(7, 6) }).count).toBe(7);
    expect(recommendCount({ use: "several", seats: 3 }).count).toBe(7);
    expect(recommendCount({ use: "several", seats: 8 }).count).toBe(9);
    expect(recommendCount({ use: "everywhere", room: room(7, 6) }).count).toBe(
      9,
    );
    expect(recommendCount({ use: "everywhere", room: room(9, 9) }).count).toBe(
      12,
    );
    const open = room(4, 5);
    open.openings = [
      { id: "o", kind: "open", wall: "top", offset: 0, width: 3 },
    ];
    expect(recommendCount({ use: "several", room: open }).count).toBe(9);
  });

  it("has a list of steps without a drawing, never the same twice", () => {
    for (const use of USES) {
      const all = generalMicSteps({ use, count: 12 });
      expect(all).toHaveLength(12);
      expect(new Set(all.map((s) => s.textKey + s.textArgs)).size).toBe(12);
      expect(generalMicSteps({ use, count: 4 })).toEqual(all.slice(0, 4));
    }
  });
});
