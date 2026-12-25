import {
  AudioChannel,
  DSPFilterType,
  ParametricEQBandType,
  type DSPConfig,
  type DSPFilter,
  type ParametricEQFilter,
} from "@/plugins/api/interfaces";
import { describe, expect, it } from "vitest";
import { statusOf } from "../applyEq";
import { chainPeak, chainResponse } from "../chain";
import { bandResponse } from "../biquad";
import { hasEq } from "../hasEq";
import { normalise, RESPONSE_FREQS } from "../measure/analysis";
import { autoFit, measuredEq } from "../measure/autofit";
import { abPlan, abProblem, loudnessChange } from "../levelMatch";
import { eqFilter, mergeDsp } from "../maDsp";
import { emptyModel, newBand, type EqModel } from "../model";
import { importPresets, exportPresets, sanitizeModel } from "../presets";
import { eqSpeaker } from "../speakers";
import { withoutTone, withTone } from "../tone";
import { mergePresets } from "../useEqualizer";
import { player } from "../../../tests/fixtures/player";
import { activeEq, versionModel } from "./activeVersion";
import { bareDsp, chainOf, composeDsp, isBare, NO_CHAIN } from "./chain";
import { measuredHere } from "./applyRoom";
import {
  BACKUP_TYPE,
  exportBackup,
  mergeBackup,
  NewerBackup,
  parseBackup,
  previewBackup,
} from "./backup";
import {
  addMeasurement,
  addVersion,
  archiveRoom,
  decodeDb,
  emptyRoom,
  encodeDb,
  fromNewerApp,
  MAX_ENTRIES,
  MEASUREMENT_POINTS,
  packRooms,
  readRooms,
  removeEntry,
  renameEntry,
  roomEntries,
  type Room,
  type RoomMeasurement,
} from "./roomData";

const curve = (seed: number) =>
  Array.from(
    { length: MEASUREMENT_POINTS },
    (_, i) => Math.round(Math.sin(i / 9 + seed) * 80) / 10,
  );
const day = (n: number) => new Date(Date.UTC(2026, 0, n)).toISOString();
const measurement = (n: number): RoomMeasurement => ({
  id: `m${n}`,
  date: day(n),
  positions: 3,
  db: curve(n),
  device: "Phone",
  calibrated: false,
});
const eq = (gain: number, freq = 60): EqModel => ({
  ...emptyModel(),
  bands: [{ ...newBand(freq), gain, q: 2 }],
});
const noDsp: DSPConfig = {
  enabled: false,
  input_gain: 0,
  output_gain: 0,
  filters: [],
};
const speakerWith = (model: EqModel, base = noDsp): DSPConfig =>
  mergeDsp(base, eqFilter(model), {}, new Set());

describe("stored rooms", () => {
  it("takes over the older one-measurement format once, without loss", () => {
    const legacy = {
      a: { date: day(1), positions: 5, db: curve(1) },
      b: { date: day(2), positions: 3, db: curve(2) },
      broken: { date: day(2), positions: 3, db: [1, 2] },
    };
    const state = readRooms(undefined, legacy);
    expect(Object.keys(state.rooms)).toEqual(["a", "b"]);
    const m = state.rooms.a.measurements[0];
    expect(m).toMatchObject({ date: day(1), positions: 5, db: curve(1) });
    // saved and read again with the old data still there: no double …
    const again = readRooms(packRooms(state), legacy);
    expect(again.rooms.a.measurements).toHaveLength(1);
    // … and one that was deleted stays deleted
    again.rooms.a = removeEntry(again.rooms.a, m.id);
    expect(
      readRooms(packRooms(again), legacy).rooms.a.measurements,
    ).toHaveLength(0);
    // a newer one written by an older app is added
    const newer = { a: { date: day(9), positions: 1, db: curve(9) } };
    expect(
      readRooms(packRooms(state), newer).rooms.a.measurements,
    ).toHaveLength(2);
  });

  it("stores a measurement in under 500 characters, to 0.1 dB", () => {
    const db = curve(3);
    expect(encodeDb(db)).toHaveLength(MEASUREMENT_POINTS * 2);
    expect(decodeDb(encodeDb(db))).toEqual(db);
    expect(decodeDb(encodeDb(db.map(() => -999)))![0]).toBeLessThan(-200);
    expect(decodeDb("too short")).toBeNull();
    expect(decodeDb("!".repeat(MEASUREMENT_POINTS * 2))).toBeNull();
  });

  it("survives a round trip", () => {
    let room = addMeasurement(emptyRoom(), {
      ...measurement(1),
      trusted: [40, 9000],
      trust: "good",
    });
    room = addVersion(room, {
      date: day(2),
      chain: NO_CHAIN,
      model: { ...eq(-4), room: "a" },
      measurementId: "m1",
      speaker: "Room",
      limit: 50,
      tone: { bass: 3, treble: 0 },
    }).room;
    room = { ...room, name: "Room" };
    room.before = { date: day(1), config: noDsp };
    const state = { rooms: { a: room }, mics: {} };
    const back = readRooms(JSON.parse(JSON.stringify(packRooms(state))));
    const plain = (r: Room) =>
      JSON.parse(JSON.stringify(r), (k, v) =>
        k === "bands"
          ? (v as { id?: string }[]).map(({ id: _id, ...b }) => b)
          : v,
      );
    expect(plain(back.rooms.a)).toEqual(plain(room));
    expect(readRooms("garbage", 7)).toEqual({ rooms: {}, mics: {} });
  });
});

describe("rooms saved by a newer app", () => {
  const later = {
    v: 1,
    plan: { a: 1 },
    mics: {},
    rooms: {
      a: {
        counter: 1,
        level: 3,
        measurements: [
          { id: "m", date: day(1), db: encodeDb(curve(1)), angle: 30 },
        ],
        versions: [
          {
            id: "v",
            n: 1,
            date: day(2),
            mood: "late",
            model: { ...eq(-4), flavour: "warm", loudness: "wrong" },
            chain: NO_CHAIN,
          },
        ],
      },
    },
  };
  it("keep what this one does not know", () => {
    const out = packRooms(readRooms(later)) as typeof later;
    expect(out).toMatchObject({ v: 1, plan: { a: 1 } });
    expect(out.rooms.a.level).toBe(3);
    expect(out.rooms.a.measurements[0].angle).toBe(30);
    expect(out.rooms.a.versions[0].mood).toBe("late");
    expect(out.rooms.a.versions[0].model.flavour).toBe("warm");
    // what it does know is still repaired
    expect(out.rooms.a.versions[0].model.loudness).toBeUndefined();
    expect(mergeBackup(readRooms(later), readRooms({}), () => true)).toEqual(
      expect.objectContaining({ plan: { a: 1 } }),
    );
  });
  it("are not touched in a format it cannot write", () => {
    expect(fromNewerApp(later)).toBe(false);
    expect(fromNewerApp(undefined)).toBe(false);
    expect(fromNewerApp({ ...later, v: 2 })).toBe(true);
    expect(() =>
      parseBackup(JSON.stringify({ ...later, v: 2, type: BACKUP_TYPE })),
    ).toThrow(NewerBackup);
  });
});

describe("versions", () => {
  const add = (room: Room, n: number, name?: string) =>
    addVersion(room, { date: day(n), chain: NO_CHAIN, model: eq(-n), name })
      .room;

  it("never reuses a number", () => {
    let room = add(add(emptyRoom(), 1), 2);
    expect(room.versions.map((v) => v.n)).toEqual([1, 2]);
    room = removeEntry(room, room.versions[1].id);
    room = add(room, 3);
    expect(room.versions.map((v) => v.n)).toEqual([1, 3]);
    expect(
      readRooms(packRooms({ rooms: { a: room }, mics: {} })).rooms.a.counter,
    ).toBe(3);
  });

  it("drops the oldest without a name first and never the one in use", () => {
    let room = emptyRoom();
    for (let n = 1; n <= MAX_ENTRIES; n++)
      room = add(room, n, n === 1 ? "Keep" : undefined);
    const active = room.versions[1].id;
    room = addMeasurement(room, measurement(20), active);
    expect(roomEntries(room)).toHaveLength(MAX_ENTRIES);
    const numbers = room.versions.map((v) => v.n);
    expect(numbers).toContain(1);
    expect(numbers).toContain(2);
    expect(numbers).not.toContain(3);
  });

  it("shows a version and its measurement as one entry", () => {
    let room = addMeasurement(emptyRoom(), measurement(1));
    room = addMeasurement(room, measurement(2));
    const { room: next, version } = addVersion(room, {
      date: day(3),
      chain: NO_CHAIN,
      model: eq(-3),
      measurementId: "m2",
    });
    const entries = roomEntries(next);
    expect(entries.map((e) => e.id)).toEqual([version.id, "m1"]);
    expect(entries[0].measurement?.id).toBe("m2");
    // a second version of the same measurement keeps it when the first goes
    const two = addVersion(next, {
      date: day(4),
      chain: NO_CHAIN,
      model: eq(-5),
      measurementId: "m2",
    }).room;
    const left = removeEntry(two, version.id);
    expect(left.measurements.map((m) => m.id)).toEqual(["m1", "m2"]);
    expect(removeEntry(next, version.id).measurements.map((m) => m.id)).toEqual(
      ["m1"],
    );
  });

  it("renames and clears a name", () => {
    const room = add(emptyRoom(), 1);
    const { id } = room.versions[0];
    expect(renameEntry(room, id, " Evening ").versions[0].name).toBe("Evening");
    expect(renameEntry(room, id, "  ").versions[0].name).toBeUndefined();
  });

  it("sets everything apart when the speaker has moved", () => {
    const room = archiveRoom(
      add(addMeasurement(emptyRoom(), measurement(1)), 2),
    );
    expect(roomEntries(room).every((e) => e.archived)).toBe(true);
    const next = add(room, 5);
    expect(next.versions.map((v) => [v.n, !!v.archived])).toEqual([
      [1, true],
      [2, false],
    ]);
  });
});

describe("what a speaker plays", () => {
  const room: Room = addVersion(
    addVersion(
      { ...emptyRoom(), before: { date: day(1), config: speakerWith(eq(2)) } },
      { date: day(2), chain: NO_CHAIN, model: { ...eq(-4), room: "a" } },
    ).room,
    { date: day(3), chain: NO_CHAIN, model: eq(-6) },
  ).room;
  const [v1, v2] = room.versions;

  it("is read from its DSP", () => {
    const now = (c: DSPConfig, r = room) => activeEq(c, r, []);
    expect(now(speakerWith(eq(-4)))).toEqual({
      kind: "version",
      id: v1.id,
      off: false,
    });
    expect(now(speakerWith(eq(-6)))).toMatchObject({ id: v2.id });
    expect(now({ ...speakerWith(eq(-6)), enabled: false })).toMatchObject({
      id: v2.id,
      off: true,
    });
    expect(now(speakerWith(eq(2))).kind).toBe("before");
    expect(now(speakerWith(eq(-4.5))).kind).toBe("changed");
    expect(now(noDsp).kind).toBe("flat");
    expect(now(noDsp, emptyRoom()).kind).toBe("flat");
  });

  it("is still the same version with its bass and treble on top", () => {
    const toned = { ...v1, tone: { bass: 4, treble: -2 } };
    const plays = speakerWith(versionModel(toned));
    const withIt = { ...room, versions: [toned, v2] };
    expect(activeEq(plays, withIt, [])).toMatchObject({ id: v1.id });
    expect(activeEq(plays, room, []).kind).toBe("changed");
  });

  it("belongs to the room when it was measured there", () => {
    const measured = (c: DSPConfig) =>
      measuredHere(activeEq(c, room, []), room);
    expect(measured(speakerWith(eq(-4)))).toBe(true);
    expect(measured(speakerWith(eq(-6)))).toBe(false);
    expect(measured(speakerWith(eq(2)))).toBe(false);
    expect(measured(speakerWith(eq(-4.5)))).toBe(true);
    expect(measuredHere({ kind: "changed" }, emptyRoom())).toBe(false);
  });

  it("keeps the mark when an EQ is saved, exported and read again", () => {
    const model = { ...eq(-4), room: "a" };
    expect(sanitizeModel(JSON.parse(JSON.stringify(model))).room).toBe("a");
    const { presets } = importPresets({}, exportPresets({ Mine: model }));
    expect(presets.Mine.room).toBe("a");
    // the mark says nothing about the sound
    expect(statusOf(speakerWith(eq(-4)), model, [])).toBe("ok");
  });
});

describe("tone", () => {
  const base: EqModel = { ...eq(-6), preamp: 0 };

  it("never makes an EQ clip, and comes off again exactly", () => {
    for (const tone of [
      { bass: 6, treble: 6 },
      { bass: -3, treble: 4 },
      { bass: 5, treble: 0, limit: 90 },
    ]) {
      const toned = withTone(base, tone);
      expect(chainPeak(toned)).toBeLessThanOrEqual(0);
      expect(withoutTone(toned)).toEqual(base);
      expect(withTone(withTone(base, { bass: 2, treble: 2 }), tone)).toEqual(
        toned,
      );
    }
    expect(withTone(base, { bass: 0, treble: 0 })).toEqual(base);
  });

  it("lifts the bass, but not below where the speaker plays", () => {
    const at = (limit?: number) => {
      const m = withTone(
        { ...emptyModel() },
        { bass: 6, treble: 0, ...(limit ? { limit } : {}) },
      );
      return chainResponse(m, [30, 45, 120]).map((v) => v - m.preamp);
    };
    const [low, , high] = at();
    expect(low).toBeGreaterThan(5);
    expect(high).toBeGreaterThan(1);
    const [deep, half, above] = at(90);
    expect(Math.abs(deep)).toBeLessThan(1);
    expect(half).toBeLessThan(2.5);
    expect(above).toBeGreaterThan(2);
  });
});

describe("the filters around a version", () => {
  const on = (type: DSPFilterType, more: object = {}) =>
    ({ type, enabled: true, ...more }) as unknown as DSPFilter;
  const limiter = on(DSPFilterType.SAFETY_LIMITER, { ceiling: -1 });
  const crossfeed = on(DSPFilterType.CROSSFEED, {
    strength: 0.3,
    soundstage: 0.5,
  });
  const tone = on(DSPFilterType.TONE_CONTROL, {
    bass_level: 4,
    mid_level: 0,
    treble_level: 2,
  });
  const none = new Set<string>();
  // an old version: bands, loudness, its own bass and treble, and filters around it
  const old = withTone(
    { ...eq(5, 90), loudness: 4, preamp: -8 },
    { bass: 6, treble: 3 },
  );
  const speaker: DSPConfig = {
    enabled: true,
    input_gain: 0,
    output_gain: -2,
    filters: [tone, eqFilter(old), crossfeed, limiter],
  };

  it("are none for a new measurement, and nothing of the old EQ is left", () => {
    const measured = normalise(
      RESPONSE_FREQS.map(
        (f) =>
          bandResponse({ ...newBand(140), gain: 8, q: 4 }, [f])[0] +
          (f < 90 ? -20 * Math.log2(90 / f) : 0),
      ),
    );
    const model = measuredEq(
      autoFit(measured, { kind: "flat", knownMic: true }),
      "a",
    );
    const next = composeDsp(speaker, eqFilter(model), NO_CHAIN, none);
    expect(next.filters.map((f) => [f.type, f.enabled])).toEqual([
      [DSPFilterType.TONE_CONTROL, false],
      [DSPFilterType.PARAMETRIC_EQ, true],
      [DSPFilterType.CROSSFEED, false],
      [DSPFilterType.SAFETY_LIMITER, true],
    ]);
    expect(Object.keys(model).sort()).toEqual([
      "bands",
      "enabled",
      "preamp",
      "room",
    ]);
    const peq = next.filters[1] as ParametricEQFilter;
    expect(peq.bands.every((b) => b.type !== "low_shelf")).toBe(true);
    expect(peq.bands.some((b) => Math.abs(b.frequency - 90) < 1)).toBe(false);
    expect(peq.preamp).toBeGreaterThan(-3.5);
    // the protective cut comes from this measurement
    expect(model.bands[0].type).toBe("HP");
    expect(model.bands[0].freq).toBeLessThan(45);
    // it counts as that version, and the way back is exact
    const version = { model, chain: NO_CHAIN };
    const room = addVersion(emptyRoom(), { date: day(1), ...version }).room;
    expect(activeEq(next, room, []).kind).toBe("version");
    const back = composeDsp(next, eqFilter(old), chainOf(speaker, none), none);
    expect(back.filters).toEqual(speaker.filters);
    expect(back.output_gain).toBe(-2);
  });

  it("are switched off while measuring, the limiter is not", () => {
    const bare = bareDsp(speaker);
    expect(bare.filters.filter((f) => f.enabled)).toEqual([limiter]);
    expect(isBare(bare)).toBe(true);
    expect(isBare(speaker)).toBe(false);
    expect(isBare({ ...speaker, enabled: false })).toBe(true);
  });
});

describe("backup", () => {
  const room = addVersion(addMeasurement(emptyRoom(), measurement(1)), {
    date: day(2),
    chain: NO_CHAIN,
    model: { ...eq(-4), room: "a" },
    measurementId: "m1",
  }).room;
  const state = { rooms: { a: room }, mics: {} };
  const file = exportBackup(state, () => "Living room");

  it("comes back whole and changes nothing that is there", () => {
    const backup = parseBackup(file);
    const merged = mergeBackup({ rooms: {}, mics: {} }, backup, () => true);
    expect(merged.rooms.a.versions[0]).toMatchObject({
      n: 1,
      measurementId: "m1",
    });
    expect(merged.rooms.a.name).toBe("Living room");
    const again = mergeBackup(state, backup, () => true);
    expect(roomEntries(again.rooms.a)).toHaveLength(1);
    expect(previewBackup(state, backup, () => true)).toEqual([
      {
        playerId: "a",
        name: "Living room",
        here: true,
        added: 0,
        present: 1,
        dropped: 0,
      },
    ]);
    expect(() => parseBackup('{"type":"other"}')).toThrow();
    expect(() => parseBackup("no json")).toThrow();
  });

  it("archives rooms whose speaker is not here", () => {
    const merged = mergeBackup(
      { rooms: {}, mics: {} },
      parseBackup(file),
      () => false,
    );
    expect(roomEntries(merged.rooms.a)[0].archived).toBe(true);
  });

  it("gives a version another number when its own is taken", () => {
    const mine = addVersion(emptyRoom(), {
      date: day(5),
      chain: NO_CHAIN,
      model: eq(1),
    }).room;
    const merged = mergeBackup(
      { rooms: { a: mine }, mics: {} },
      parseBackup(file),
      () => true,
    );
    expect(merged.rooms.a.versions.map((v) => v.n)).toEqual([1, 2]);
    expect(merged.rooms.a.counter).toBe(2);
  });
});

describe("level-matched A/B", () => {
  it("hears a level as a level and weighs the bass less than the midrange", () => {
    const flat = Array.from({ length: 200 }, () => -5);
    expect(loudnessChange([flat, flat])).toBeCloseTo(-5, 5);
    const boost = (freq: number) => abPlan(speakerWith(eq(8, freq))).changeDb;
    expect(boost(40)).toBeGreaterThan(0);
    expect(boost(40)).toBeLessThan(boost(1500));
  });

  it("turns the louder one down and leaves everything else alone", () => {
    const limiter = {
      type: DSPFilterType.SAFETY_LIMITER as const,
      enabled: true,
      ceiling: -1,
    };
    const base = { ...noDsp, output_gain: -1, filters: [limiter] };
    const quiet = speakerWith({ ...eq(6), preamp: -7 }, base);
    const plan = abPlan(quiet);
    expect(plan.changeDb).toBeLessThan(0);
    expect(plan.withEq).toBe(quiet);
    expect(plan.withoutEq.enabled).toBe(true);
    expect(plan.withoutEq.output_gain).toBe(-1);
    expect(plan.withoutEq.filters.map((f) => [f.type, f.enabled])).toEqual([
      [DSPFilterType.PARAMETRIC_EQ, false],
      [DSPFilterType.GAIN, true],
      [DSPFilterType.SAFETY_LIMITER, true],
    ]);
    expect((plan.withoutEq.filters[1] as { gain: number }).gain).toBeCloseTo(
      plan.changeDb,
      5,
    );
    const loud = abPlan(speakerWith(eq(6, 1000), base));
    expect(loud.changeDb).toBeGreaterThan(0);
    expect(loud.withEq.output_gain).toBe(-1);
    expect(
      (
        loud.withEq.filters.find((f) => f.type === DSPFilterType.GAIN) as {
          gain: number;
        }
      ).gain,
    ).toBeCloseTo(-loud.changeDb, 5);
    expect(loud.withoutEq.output_gain).toBe(-1);
  });

  it("says when there is nothing to compare or the level is not known", () => {
    expect(abProblem(noDsp)).toBe("no_eq");
    expect(abProblem(speakerWith(eq(3)))).toBeNull();
    expect(
      abProblem({
        ...speakerWith(eq(3)),
        filters: [
          {
            type: DSPFilterType.CONVOLUTION,
            enabled: true,
            ir_id: "x",
            gain: 0,
            per_channel_irs: {},
          },
        ],
      }),
    ).toBe("unknown_filter");
  });
});

describe("the player's EQ button", () => {
  it("opens the leader's room, and nothing for a group player", () => {
    const leader = player({ player_id: "lead" });
    const follower = player({ player_id: "f", synced_to: "lead" });
    const players = { lead: leader, f: follower };
    expect(eqSpeaker(follower, players)?.player_id).toBe("lead");
    expect(eqSpeaker(leader, players)?.player_id).toBe("lead");
    expect(eqSpeaker(undefined, players)).toBeUndefined();
    expect(
      eqSpeaker({ ...leader, type: "group" as typeof leader.type }, players),
    ).toBeUndefined();
  });

  it("knows an EQ that does something", () => {
    expect(hasEq(speakerWith(eq(-3)))).toBe(true);
    expect(hasEq(speakerWith(eq(0)))).toBe(false);
    expect(hasEq({ ...speakerWith(eq(-3)), enabled: false })).toBe(false);
    const cut: DSPConfig = {
      ...noDsp,
      enabled: true,
      filters: [
        {
          type: DSPFilterType.PARAMETRIC_EQ,
          enabled: true,
          preamp: 0,
          per_channel_preamp: {},
          bands: [
            {
              frequency: 40,
              q: 0.7,
              gain: 0,
              type: ParametricEQBandType.HIGH_PASS,
              enabled: true,
              channel: AudioChannel.ALL,
            },
          ],
        },
      ],
    };
    expect(hasEq(cut)).toBe(true);
  });
});

describe("presets from two pages", () => {
  it("keeps what the other page saved, changed and deleted", () => {
    const base = { a: 1, b: 2, c: 3 };
    const mine = { a: 1, b: 20, c: 3, mine: 5 };
    const theirs = { a: 10, b: 2, theirs: 6 };
    expect(mergePresets(base, mine, theirs)).toEqual({
      a: 10,
      b: 20,
      mine: 5,
      theirs: 6,
    });
  });
});

it("keeps how long the room rang, and only when it makes sense", () => {
  const stored = (decay: unknown) =>
    readRooms(
      JSON.parse(
        JSON.stringify({
          v: 1,
          rooms: {
            a: {
              counter: 0,
              versions: [],
              measurements: [
                { id: "m", date: day(1), db: encodeDb(curve(1)), decay },
              ],
            },
          },
        }),
      ),
    );
  const again = (decay: unknown) =>
    readRooms(packRooms(stored(decay))).rooms.a.measurements[0].decay;
  const rings = { seconds: 0.62, doubleSlope: true };
  expect(again(rings)).toEqual(rings);
  expect(again({ seconds: null, doubleSlope: false })?.seconds).toBeNull();
  expect(again({ seconds: -3 })).toBeUndefined();
  expect(again("long")).toBeUndefined();
});
