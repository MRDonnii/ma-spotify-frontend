// What the first Equalizer saved, exactly as it wrote it (made by running it), taken over whole:
// the EQ, the presets, the chosen speakers and one measurement per speaker. Claude AI, 2026-12-20.
import { api } from "@/plugins/api";
import type { User } from "@/plugins/api/interfaces";
import { store } from "@/plugins/store";
import { flushPromises } from "@vue/test-utils";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { user } from "../../tests/fixtures/user";
import { firHash } from "./applyEq";
import { roomEntries } from "./rooms/roomData";
import { ROOMS_PREFERENCE_KEY, useRooms } from "./rooms/useRooms";
import type { EqModel } from "./model";
import { EQ_PREFERENCE_KEY, useEqualizer } from "./useEqualizer";

const EVENING = {
  enabled: true,
  preamp: -6.5,
  earPreamp: { L: -1.5 },
  loudness: 4,
  autoBalance: true,
  bands: [
    {
      id: "bmxw2px4wbwj2m",
      enabled: true,
      type: "HP",
      freq: 38,
      gain: 0,
      q: 0.7071067811865476,
      slope: 48,
      lr: true,
    },
    {
      id: "bmxw2px4wc3nxd",
      enabled: true,
      type: "PK",
      freq: 62.5,
      gain: -7.2,
      q: 4.1,
      channel: "L",
    },
    {
      id: "bmxw2px4wdxq95",
      enabled: false,
      type: "HSC",
      freq: 9000,
      gain: 2.5,
      q: 0.7071067811865476,
    },
  ],
  speakers: { distL: 2.4, distR: 3.1, invertL: false, invertR: true },
  effects: {
    manage: true,
    crossfeed: { enabled: true, strength: 0.3, soundstage: 0.4 },
    balance: -10,
    width: 1.2,
    dynamics: "night",
  },
  fir: { irId: "wav1", name: "speaker.wav", gain: -3 },
};
const GRAPHIC = {
  enabled: false,
  preamp: -3,
  bands: [],
  graphic: [
    [20, -2],
    [1000, 0],
    [16000, 3.5],
  ],
};
const curve = (top: number) =>
  Array.from(
    { length: 240 },
    (_, i) => (Math.round(Math.sin(i / 9) * top * 10) + 0) / 10,
  );
const OLD = {
  current: EVENING,
  presetName: "Evening",
  presets: { Evening: EVENING, Graphic: GRAPHIC },
  speakers: ["speaker-1"],
  measurements: {
    "speaker-1": {
      date: "2026-11-24T19:12:03.511Z",
      positions: 5,
      db: curve(8),
    },
    "speaker-2": {
      date: "2026-11-25T08:00:00.000Z",
      positions: 3,
      db: curve(5),
    },
  },
};

const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const plain = (v: unknown) =>
  JSON.parse(JSON.stringify(v), function (this: { freq?: number }, k, x) {
    return k === "id" && this.freq ? undefined : x;
  }) as unknown;
let server: User;
beforeEach(() => {
  server = user({
    user_id: "legacy",
    preferences: { theme: "dark", [EQ_PREFERENCE_KEY]: copy(OLD) },
  });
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
});

it("reads the EQ, every preset and the chosen speakers unchanged", () => {
  const { state } = useEqualizer();
  expect(plain(state.value)).toEqual(plain(OLD));
});

it("gives an EQ the fingerprint the old one did, so its impulse response is found", () => {
  const { state } = useEqualizer();
  expect(firHash(state.value.presets.Graphic)).toBe("2ac61683");
  // whatever order the settings were made in
  expect(firHash(EVENING as unknown as EqModel)).toBe(
    firHash(state.value.current),
  );
});

it("takes over every measurement, and leaves the old ones where they are", async () => {
  const { state, updateRoom } = useRooms();
  await flushPromises();
  for (const [id, m] of Object.entries(OLD.measurements))
    expect(state.value.rooms[id].measurements).toMatchObject([m]);
  expect(await updateRoom("speaker-1", (r) => ({ ...r, name: "One" }))).toBe(
    true,
  );
  expect(server.preferences![EQ_PREFERENCE_KEY]).toEqual(OLD);
  expect(server.preferences!.theme).toBe("dark");
  expect(
    Object.keys(
      (server.preferences![ROOMS_PREFERENCE_KEY] as { rooms: object }).rooms,
    ),
  ).toEqual(["speaker-1", "speaker-2"]);

  // and a change on the general page keeps them too
  const eq = useEqualizer();
  expect(await eq.savePreset("New")).toBe(true);
  const saved = server.preferences![EQ_PREFERENCE_KEY] as typeof OLD;
  expect(saved.measurements).toEqual(OLD.measurements);
  expect(plain(saved.presets)).toMatchObject(plain(OLD.presets) as object);
});

it("renames and deletes one before anything else was saved", async () => {
  const { state, updateRoom } = useRooms();
  await flushPromises();
  const { removeEntry, renameEntry } = await import("./rooms/roomData");
  const second = roomEntries(state.value.rooms["speaker-2"])[0].id;
  await updateRoom("speaker-2", (r) => renameEntry(r, second, "Sofa"));
  expect(state.value.rooms["speaker-2"].measurements[0].name).toBe("Sofa");
  await updateRoom("speaker-2", (r) => removeEntry(r, second));
  expect(state.value.rooms["speaker-2"].measurements).toEqual([]);
  expect(state.value.rooms["speaker-1"].measurements).toHaveLength(1);
});

it("takes a newer measurement over, but not an older one that comes back", async () => {
  const { state, updateRoom } = useRooms();
  await flushPromises();
  await updateRoom("speaker-1", (r) => r);
  const save = async (date: string) => {
    const eq = copy(OLD);
    eq.measurements["speaker-1"].date = date;
    server.preferences = { ...server.preferences, [EQ_PREFERENCE_KEY]: eq };
    await updateRoom("speaker-1", (r) => r);
    return state.value.rooms["speaker-1"].measurements.map((m) => m.date);
  };
  const first = OLD.measurements["speaker-1"].date;
  const second = "2026-12-01T10:00:00.000Z";
  expect(await save(second)).toEqual([first, second]);
  expect(await save(first)).toEqual([first, second]);
  expect(await save(second)).toEqual([first, second]);
});
