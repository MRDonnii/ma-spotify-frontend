import type { DSPConfig } from "@/plugins/api/interfaces";
import { describe, expect, it } from "vitest";
import { player } from "../../../tests/fixtures/player";
import { eqFilter } from "../maDsp";
import { emptyModel, newBand } from "../model";
import { belongsElsewhere } from "./applyRoom";
import { NO_CHAIN } from "./chain";
import { formerRooms, moveRoom } from "./moveRoom";
import {
  addVersion,
  emptyRoom,
  MEASUREMENT_POINTS,
  packRooms,
  readRooms,
  type Room,
} from "./roomData";

const eq = (gain: number) => ({
  ...emptyModel(),
  bands: [{ ...newBand(80), gain }],
});
const dsp = (gain: number): DSPConfig => ({
  enabled: true,
  input_gain: 0,
  output_gain: 0,
  filters: [eqFilter(eq(gain))],
});
const room = (...gains: number[]): Room =>
  gains.reduce(
    (r, gain) =>
      addVersion(r, {
        date: `2026-01-0${r.counter + 1}`,
        model: { ...eq(gain), room: "old" },
        chain: NO_CHAIN,
      }).room,
    emptyRoom(),
  );
const state = (rooms: Record<string, Room>) => ({ rooms, mics: {} });
const gains = (r: Room) =>
  r.versions.map((v) => [v.n, v.model.bands[0].gain, v.name]);

describe("a speaker with a new id", () => {
  it("gets its versions back, usable where it is now", () => {
    const old = { ...room(1, 2), before: { date: "2025", config: dsp(-1) } };
    const next = moveRoom(state({ old, other: room(9) }), "old", "new", "x");
    expect(Object.keys(next.rooms)).toEqual(["other", "new"]);
    expect(gains(next.rooms.new)).toEqual(gains(old));
    expect(next.rooms.new.before).toEqual(old.before);
    for (const v of next.rooms.new.versions)
      expect(belongsElsewhere(v.model, "new")).toBe(false);
  });

  it("loses nothing when both ids have something saved", () => {
    const old = {
      ...room(1, 2, 3, 4, 5, 6),
      before: { date: "2025", config: dsp(-1) },
    };
    const here = {
      ...room(7, 8, 9),
      before: { date: "2026", config: dsp(-2) },
    };
    const next = moveRoom(state({ old, new: here }), "old", "new", "By hand")
      .rooms.new;
    expect(next.versions).toHaveLength(10);
    expect(new Set(next.versions.map((v) => v.n)).size).toBe(10);
    expect(next.before).toEqual(old.before);
    expect(gains(next).at(-1)).toEqual([10, -2, "By hand"]);
    // what it played then is version 2: no need to keep it twice
    const known = { ...here, before: { date: "2026", config: dsp(2) } };
    expect(
      moveRoom(state({ old, new: known }), "old", "new", "x").rooms.new
        .versions,
    ).toHaveLength(9);
  });

  it("does not take the measurement in the older format over again", () => {
    const legacy = {
      old: {
        date: "2025",
        positions: 3,
        db: Array(MEASUREMENT_POINTS).fill(1),
      },
    };
    const next = moveRoom(readRooms(undefined, legacy), "old", "new", "x");
    const again = readRooms(
      JSON.parse(JSON.stringify(packRooms(next))),
      legacy,
    );
    expect(again.rooms.new.measurements).toHaveLength(1);
    expect(again.rooms.old.measurements).toHaveLength(0);
  });

  it("is only recognised by the ids the server names, when nothing else has them", () => {
    const now = player({ player_id: "new", legacy_ids: ["old", "gone"] });
    const rooms = state({ old: room(1), other: room(2) });
    expect(formerRooms(now, rooms, { new: now })).toEqual(["old"]);
    expect(
      formerRooms(now, rooms, { new: now, old: player({ player_id: "old" }) }),
    ).toEqual([]);
    expect(moveRoom(rooms, "gone", "new", "x")).toBe(rooms);
  });
});
