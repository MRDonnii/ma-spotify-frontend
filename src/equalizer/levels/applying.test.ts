// Turning speakers down and back, against speakers and an account that only exist in memory:
// what is saved, what happens when a speaker refuses, and the volume of a check.
// Claude AI, 2026-12-20.
import { api } from "@/plugins/api";
import {
  DSPFilterType,
  type DSPConfig,
  type User,
} from "@/plugins/api/interfaces";
import { store } from "@/plugins/store";
import { flushPromises } from "@vue/test-utils";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { player } from "../../../tests/fixtures/player";
import { user } from "../../../tests/fixtures/user";
import {
  DEFAULT_SOUND,
  soundOf,
  withEvening,
  withoutEvening,
} from "../evening/layer";
import { toParametricEq } from "../maDsp";
import { emptyModel, newBand } from "../model";
import { putBackBefore, putOn } from "../rooms/applyRoom";
import { NO_CHAIN } from "../rooms/chain";
import { emptyRoom } from "../rooms/roomData";
import { trailingGainFilter } from "../limiter";
import { levelState } from "./gain";
import { LEVELS_PREFERENCE_KEY, useLevels } from "./useLevels";
import {
  holdVolume,
  restorePendingVolume,
  type VolumeHold,
} from "./volumeHold";

const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const model = (gain: number) => ({
  ...emptyModel(),
  preamp: -gain,
  bands: [{ ...newBand(100), gain }],
});
let held: Record<string, DSPConfig>;
let server: User;
let refuses: string | null;
const levels = useLevels();
const stateOf = (id: string) =>
  levelState(held[id], levels.state.value.applied[id]);

beforeEach(async () => {
  refuses = null;
  const dsp = (gain: number): DSPConfig => ({
    enabled: true,
    input_gain: 0,
    output_gain: 0,
    filters: [toParametricEq(model(gain))],
  });
  held = { a: dsp(2), b: dsp(4) };
  server = user({ preferences: { other: 1 } });
  store.currentUser = copy(server);
  for (const id of ["a", "b"])
    api.players[id] = player({ player_id: id, name: id, volume_level: 20 });
  vi.spyOn(api, "getCurrentUserInfo").mockImplementation(async () =>
    copy(server),
  );
  vi.spyOn(api, "updateUser").mockImplementation(async (_id, updates) => {
    server = { ...server, preferences: copy(updates.preferences!) };
    return copy(server);
  });
  vi.spyOn(api, "getDSPConfig").mockImplementation(async (id) =>
    copy(held[id]),
  );
  vi.spyOn(api, "saveDSPConfig").mockImplementation(async (id, c) => {
    if (id === refuses) throw new Error("no");
    return (held[id] = copy(c));
  });
  vi.spyOn(api, "getDSPIRs").mockResolvedValue([]);
  vi.spyOn(api, "getDSPPresets").mockResolvedValue([]);
  await flushPromises();
});
afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  delete api.players.a;
  delete api.players.b;
});

it("turns speakers down, keeps it through every EQ, and takes it off again", async () => {
  const before = copy(held);
  expect(await levels.setLevels({ a: -4, b: 0 })).toEqual([]);
  expect(held.a.output_gain).toBe(0);
  expect(trailingGainFilter(held.a.filters)?.gain).toBe(-4);
  expect(held.a.filters.at(-1)?.type).toBe(DSPFilterType.SAFETY_LIMITER);
  // b had nothing to change, so it was not interrupted
  expect(api.saveDSPConfig).toHaveBeenCalledTimes(1);
  expect(server.preferences).toHaveProperty(LEVELS_PREFERENCE_KEY);
  expect(server.preferences?.other).toBe(1);

  await putOn("a", model(6), NO_CHAIN, "Room");
  expect(trailingGainFilter(held.a.filters)?.gain).toBe(-4);
  const room = { ...emptyRoom(), before: { date: "", config: before.a } };
  await putBackBefore("a", room);
  expect(trailingGainFilter(held.a.filters)?.gain).toBe(-4);
  expect(
    held.a.filters.filter(
      (f) =>
        f.type !== DSPFilterType.GAIN &&
        f.type !== DSPFilterType.SAFETY_LIMITER,
    ),
  ).toEqual(before.a.filters);

  expect(await levels.setLevels({ a: 0 })).toEqual([]);
  expect(held.a).toEqual({ ...before.a, preset_id: null });
});

it("forgets an adjustment a speaker did not take, and keeps the others", async () => {
  refuses = "b";
  expect(await levels.setLevels({ a: -2, b: -3 })).toEqual(["b"]);
  expect(trailingGainFilter(held.a.filters)?.gain).toBe(-2);
  expect(trailingGainFilter(held.b.filters)).toBeNull();
  expect(levels.state.value.applied.a.db).toBe(-2);
  expect(stateOf("b")).toBe("none");
});

it.each([-2, 0])(
  "still knows the speaker's own gain when the change to %s dB never arrived",
  async (to) => {
    held.a.output_gain = -1.25;
    await levels.setLevels({ a: -5 });
    // the connection is lost, or the page closed, between saving and the speaker
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.spyOn(api, "saveDSPConfig").mockRejectedValueOnce(new Error("lost"));
    vi.mocked(api.saveDSPConfig).mockRejectedValueOnce(new Error("lost"));
    expect(await levels.setLevels({ a: to })).toEqual(["a"]);
    expect(stateOf("a")).toBe("on");
    expect(await levels.setLevels({ a: 0 })).toEqual([]);
    expect(held.a.output_gain).toBe(-1.25);
    expect(stateOf("a")).toBe("none");
  },
);

it("does not add to what another page has turned a speaker down by", async () => {
  const other = { a: { db: -5, own: 0, date: "" } };
  server.preferences = {
    [LEVELS_PREFERENCE_KEY]: { v: 1, round: null, checks: {}, applied: other },
  };
  held.a.output_gain = -5;
  await levels.setLevels({ a: -5 });
  expect(trailingGainFilter(held.a.filters)?.gain).toBe(-5);
  expect(held.a.output_gain).toBe(0);
  await levels.setLevels({ a: 0 });
  expect(trailingGainFilter(held.a.filters)).toBeNull();
  expect(held.a.output_gain).toBe(0);
});

it("gives a DSP that was off back exactly, also by way of the sound from before", async () => {
  held.a = { ...held.a, enabled: false, input_gain: 4, output_gain: -6 };
  const before = copy(held.a);
  await levels.setLevels({ a: -3 });
  // neither its filters nor its gains were heard, so they are not now
  expect(held.a).toMatchObject({
    enabled: true,
    input_gain: 0,
    output_gain: 0,
  });
  expect(trailingGainFilter(held.a.filters)?.gain).toBe(-3);
  expect(
    held.a.filters.some(
      (f) =>
        f.enabled &&
        f.type !== DSPFilterType.GAIN &&
        f.type !== DSPFilterType.SAFETY_LIMITER,
    ),
  ).toBe(false);

  await putOn("a", model(6), NO_CHAIN, "Room");
  await putBackBefore("a", {
    ...emptyRoom(),
    before: { date: "", config: before },
  });
  expect(trailingGainFilter(held.a.filters)?.gain).toBe(-3);
  expect(
    held.a.filters.some(
      (f) =>
        f.enabled &&
        f.type !== DSPFilterType.GAIN &&
        f.type !== DSPFilterType.SAFETY_LIMITER,
    ),
  ).toBe(false);
  await levels.setLevels({ a: 0 });
  expect(held.a).toEqual({ ...before, preset_id: null });
});

it("changes no speaker when it cannot be saved what to go back to", async () => {
  vi.spyOn(api, "updateUser").mockRejectedValue(new Error("offline"));
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  expect(await levels.setLevels({ a: -2 })).toEqual(["a"]);
  vi.mocked(api.getCurrentUserInfo).mockRejectedValue(new Error("offline"));
  await expect(levels.setLevels({ a: -2 })).rejects.toThrow();
  expect(api.saveDSPConfig).not.toHaveBeenCalled();
});

/** What a closed tab leaves behind: the note in the browser and the volume of the check. */
async function closed(hold: VolumeHold) {
  const note = localStorage.getItem("sp-eq-level-volume")!;
  await hold.restore();
  localStorage.setItem("sp-eq-level-volume", note);
  api.players.a.volume_level = 30;
}

it("puts a speaker's volume back, also after a closed tab, but not over a newer one", async () => {
  vi.useFakeTimers();
  const set = vi
    .spyOn(api, "playerCommandVolumeSet")
    .mockImplementation(async (id, v) => {
      api.players[id].volume_level = v;
    });
  const start = holdVolume("a", 30);
  await vi.runAllTimersAsync();
  const hold = await start;
  vi.useRealTimers();
  expect(api.players.a.volume_level).toBe(30);
  expect(hold.still()).toBe(true);
  // not while the check runs
  await restorePendingVolume();
  expect(api.players.a.volume_level).toBe(30);
  // the tab closes here; the next visit puts it back
  await closed(hold);
  await restorePendingVolume();
  expect(api.players.a.volume_level).toBe(20);

  vi.useFakeTimers();
  const second = holdVolume("a", 30);
  await vi.runAllTimersAsync();
  const moved = await second;
  vi.useRealTimers();
  api.players.a.volume_level = 45;
  expect(moved.still()).toBe(false);
  await closed(moved);
  api.players.a.volume_level = 45;
  set.mockClear();
  await restorePendingVolume();
  expect(set).not.toHaveBeenCalled();
  expect(api.players.a.volume_level).toBe(45);
});

it("remembers the volume of every speaker it could not put back", async () => {
  vi.useFakeTimers();
  let offline = false;
  vi.spyOn(api, "playerCommandVolumeSet").mockImplementation(async (id, v) => {
    if (offline) throw new Error("lost");
    api.players[id].volume_level = v;
  });
  const hold = async (id: string) => {
    const start = holdVolume(id, 30);
    await vi.runAllTimersAsync();
    return start;
  };
  const first = await hold("a");
  offline = true;
  await expect(first.restore()).rejects.toThrow();
  offline = false;
  // the same speaker again: 30 is not its own volume
  const again = await hold("a");
  offline = true;
  await expect(again.restore()).rejects.toThrow();
  offline = false;
  await hold("b").then((h) => h.restore());
  vi.useRealTimers();
  expect(api.players.a.volume_level).toBe(30);
  await restorePendingVolume();
  expect(api.players.a.volume_level).toBe(20);
  expect(api.players.b.volume_level).toBe(20);
});

it("turns a speaker down without touching its evening mode", async () => {
  held.a = withEvening(held.a, DEFAULT_SOUND);
  expect(await levels.setLevels({ a: -3 })).toEqual([]);
  expect(soundOf(held.a)).not.toBeNull();
  expect(trailingGainFilter(withoutEvening(held.a).filters)?.gain).toBe(-3);
  expect(await levels.setLevels({ a: 0 })).toEqual([]);
  expect(trailingGainFilter(withoutEvening(held.a).filters)).toBeNull();
});
