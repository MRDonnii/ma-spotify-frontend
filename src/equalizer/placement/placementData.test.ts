import { api } from "@/plugins/api";
import type { User } from "@/plugins/api/interfaces";
import { store } from "@/plugins/store";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { player } from "../../../tests/fixtures/player";
import { user } from "../../../tests/fixtures/user";
import { FURNITURE_SIZE, type Furniture } from "../roomplan/types";
import {
  allPlaces,
  copyOf,
  fromCentre,
  FURNITURE_KINDS,
  keepFurniture,
  newFurniture,
  newOpening,
  openingAt,
  openingCentre,
  placesIn,
  ROOM_STARTS,
  startRoom,
} from "./furniture";
import {
  atItsBest,
  listeningUse,
  newPlacement,
  readPlacement,
  seatsOf,
  tidy,
  toRoomPlan,
  withSpeaker,
  type Placement,
} from "./placementData";
import {
  PLACEMENT_PREFERENCE_KEY,
  savedPlacement,
  savePlacement,
  speakerLowestHz,
} from "./usePlacements";

const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const room = { width: 4, depth: 5 };
const thing = (more: Partial<Furniture>): Furniture => ({
  id: "f",
  kind: "sofa",
  x: 2,
  y: 4.4,
  width: FURNITURE_SIZE.sofa.width,
  depth: FURNITURE_SIZE.sofa.depth,
  rotation: 180,
  ...more,
});

describe("furniture", () => {
  it("turns clockwise: facing up, its front is up", () => {
    const front = fromCentre(thing({}), { x: 0, y: 1 });
    expect(front.x).toBeCloseTo(2);
    expect(front.y).toBeCloseTo(3.4);
    expect(fromCentre(thing({ rotation: 90 }), { x: 0, y: 1 }).x).toBeCloseTo(
      1,
    );
  });

  it("counts the places from the left of whoever sits there", () => {
    const places = placesIn(thing({}));
    expect(places.map((p) => p.id)).toEqual(["f:0", "f:1", "f:2"]);
    // facing up the drawing, left is left
    expect(places[0].x).toBeLessThan(places[2].x);
    expect(places[1].x).toBeCloseTo(2);
    expect(placesIn(thing({ kind: "bookcase" }))).toEqual([]);
    const corner = { ...thing({ kind: "cornerSofa" }), width: 2.7, depth: 1.8 };
    expect(placesIn(corner)).toHaveLength(4);
    for (const side of ["left", "right"] as const)
      for (const p of placesIn({ ...corner, side })) {
        expect(Math.abs(p.x - corner.x)).toBeLessThan(1.35);
        expect(Math.abs(p.y - corner.y)).toBeLessThan(0.9);
      }
  });

  it("stays inside the room, against a wall when let go near it", () => {
    expect(keepFurniture(thing({ x: 9, y: 9 }), room)).toMatchObject({
      x: 2.95,
      y: 4.55,
    });
    expect(keepFurniture(thing({ y: 4.47 }), room).y).toBe(4.47);
    expect(keepFurniture(thing({ y: 4.47 }), room, true).y).toBe(4.55);
    const big = keepFurniture(thing({ width: 6, depth: 6 }), {
      width: 2,
      depth: 2,
    });
    expect([big.x, big.y]).toEqual([1, 1]);
    const curtain = keepFurniture(
      thing({ kind: "curtains", x: 0.3, y: 2, depth: 0.15 }),
      room,
    );
    expect(curtain.rotation).toBe(270);
    expect(curtain.x).toBeCloseTo(0.08);
  });

  it("puts every new thing and its copy in the room", () => {
    for (const kind of FURNITURE_KINDS) {
      const f = newFurniture(kind, room);
      const second = copyOf(f, room);
      expect(second.id).not.toBe(f.id);
      for (const t of [f, second]) {
        expect(t.x).toBeGreaterThan(0);
        expect(t.y).toBeLessThan(5);
      }
    }
  });

  it("keeps windows and doors on the walls", () => {
    const door = openingAt(newOpening("door", room), { x: 3.9, y: 0.1 }, room);
    expect(door).toMatchObject({ wall: "top", offset: 3.1 });
    const left = openingAt(door, { x: 0.1, y: 2 }, room);
    expect(openingCentre(left, room)).toEqual({ x: 0, y: 2 });
  });

  it("starts rooms with everything where it fits, and one main seat", () => {
    for (const name of ROOM_STARTS) {
      const start = startRoom(name);
      for (const f of start.furniture) {
        expect([name, f.kind, keepFurniture(f, start.size)]).toEqual([
          name,
          f.kind,
          f,
        ]);
      }
      const main = allPlaces(start.furniture).some((p) => p.id === start.main);
      expect(main).toBe(name !== "bathroom");
    }
  });
});

describe("a placement", () => {
  const withSofa = (): Placement =>
    tidy({
      ...newPlacement({ id: "martinlogan-vista" }),
      furniture: [thing({ x: 2, y: 4 })],
      mainPlace: "f:1",
    });

  it("keeps the main seat in the sofa, wherever it is moved", () => {
    const p = withSofa();
    expect(p.layout.seat).toEqual({ x: 200, y: 410 });
    const moved = tidy({ ...p, furniture: [thing({ x: 1.5, y: 3 })] });
    expect(moved.layout.seat).toEqual({ x: 150, y: 310 });
    const without = tidy({ ...p, furniture: [] });
    expect(without.mainPlace).toBeUndefined();
    expect(without.layout.seat).toEqual({ x: 200, y: 410 });
  });

  it("knows who listens where", () => {
    const p = withSofa();
    expect(seatsOf(p).map((s) => [s.id, s.priority])).toEqual([
      ["f:1", 1],
      ["f:0", 2],
      ["f:2", 3],
    ]);
    const use = (x: Placement) => listeningUse(x, allPlaces(x.furniture));
    expect(use(p)).toBe("sofa");
    expect(use({ ...p, everywhere: true })).toBe("everywhere");
    expect(use({ ...p, furniture: [] })).toBe("chair");
    const table = thing({ id: "t", kind: "diningTable", x: 1, y: 1 });
    expect(use({ ...p, furniture: [...p.furniture, table] })).toBe("several");
  });

  it("moves the sofa along to the best spot, or places the speakers around it", () => {
    const p = withSofa();
    const best = atItsBest(p, true).placement;
    const main = seatsOf(best)[0];
    expect(main.id).toBe("f:1");
    expect(best.layout.seat.x).toBeCloseTo(main.x * 100);
    expect(best.layout.seat.y).toBeCloseTo(main.y * 100);
    const fixed = atItsBest(p, false).placement;
    expect(fixed.furniture).toEqual(p.furniture);
  });

  it("turns the speakers the way the rest of the module does", () => {
    const p = withSofa();
    p.layout.speakers.forEach((s) => (s.toe = 20));
    const plan = toRoomPlan(p);
    // the left one is turned to the right: counter-clockwise when it faces down
    expect(plan.speakers.map((s) => s.rotation)).toEqual([340, 20]);
    expect(plan.room).toMatchObject({ width: 4.2, depth: 5 });
  });

  it("is the same after it has been stored", () => {
    const p: Placement = {
      ...withSofa(),
      openings: [newOpening("window", room)],
      done: [0, 2],
      micCount: 5,
      mics: { 3: { x: 1, y: 2 } },
    };
    expect(readPlacement(copy(p))).toEqual(tidy(p));
    const small = withSpeaker(p, { id: "google-nest-audio" });
    expect(small.layout.speakers).toHaveLength(1);
    expect(small.done).toEqual([]);
    expect(readPlacement(copy(small))).toEqual(small);
  });

  it("survives whatever is stored", () => {
    expect(readPlacement(null)).toBeNull();
    expect(readPlacement({ speaker: { id: "gone" } })).toBeNull();
    const p = readPlacement({
      speaker: { own: { type: "dipole", name: 4, width: -2 } },
      layout: { room: { width: "x", length: 1e9 }, speakers: [{}] },
      furniture: [{ kind: "piano" }, { kind: "rug", x: NaN }, 7],
      openings: [{ kind: "door", wall: "roof" }],
      surfaces: 3,
      mics: { 99: {} },
    })!;
    expect(p.layout.speakers).toHaveLength(2);
    expect(p.layout.room.length).toBe(1500);
    expect(p.furniture).toHaveLength(1);
    expect(p.openings).toEqual([]);
    expect(p.mics).toEqual({});
  });
});

describe("saving placements", () => {
  let server: User;
  beforeEach(() => {
    server = user({ preferences: { other: 1 } });
    store.currentUser = copy(server);
    vi.spyOn(api, "getCurrentUserInfo").mockImplementation(async () =>
      copy(server),
    );
    vi.spyOn(api, "updateUser").mockImplementation(async (_id, updates) => {
      server = { ...server, preferences: copy(updates.preferences!) };
      return copy(server);
    });
  });
  afterEach(() => {
    vi.restoreAllMocks();
    store.currentUser = undefined;
    delete api.players.a;
  });

  it("leaves what another device saved meanwhile", async () => {
    const vista = newPlacement({ id: "martinlogan-vista" });
    server.preferences![PLACEMENT_PREFERENCE_KEY] = {
      v: 1,
      players: { b: copy(vista) },
    };
    expect(await savePlacement("a", vista)).toBe(true);
    expect(savedPlacement("a")).toEqual(vista);
    expect(savedPlacement("b")).toEqual(vista);
    expect(server.preferences!.other).toBe(1);
    expect(await savePlacement("a", null)).toBe(true);
    expect(savedPlacement("a")).toBeNull();
    expect(savedPlacement("b")).not.toBeNull();
  });

  it("says when it could not save", async () => {
    vi.spyOn(api, "getCurrentUserInfo").mockRejectedValue(new Error("gone"));
    expect(
      await savePlacement("a", newPlacement({ id: "martinlogan-vista" })),
    ).toBe(false);
  });

  it("tells the EQ how low the speaker plays", async () => {
    expect(speakerLowestHz("a")).toBeNull();
    api.players.a = player({ player_id: "a" });
    api.players.a.device_info = {
      ...api.players.a.device_info,
      model: "Nest Audio",
      manufacturer: "Google",
    };
    expect(speakerLowestHz("a")).toBe(60);
    await savePlacement("a", newPlacement({ id: "martinlogan-vista" }));
    expect(speakerLowestHz("a")).toBe(43);
    await savePlacement(
      "a",
      newPlacement({ own: { name: "", type: "open-baffle" } }),
    );
    expect(speakerLowestHz("a")).toBeNull();
  });
});
