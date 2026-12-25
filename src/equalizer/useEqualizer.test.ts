// The general EQ and the presets on their way to the server, against an account that only
// exists in memory. Claude AI, 2026-12-20.
import { refreshCurrentUser } from "@/composables/userPreferences";
import { api } from "@/plugins/api";
import type { User } from "@/plugins/api/interfaces";
import { store } from "@/plugins/store";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { user } from "../../tests/fixtures/user";
import { emptyModel, newBand } from "./model";
import { EQ_PREFERENCE_KEY, useEqualizer, type EqState } from "./useEqualizer";

const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const bass = (gain: number) => ({
  ...emptyModel(),
  bands: [{ ...newBand(80), gain }],
});
let server: User;
let away = false;
let users = 0;
const saved = () => server.preferences![EQ_PREFERENCE_KEY] as EqState;
const names = () => Object.keys(saved()?.presets ?? {});
/** another device saves, and the app hears of it */
async function elsewhere(change: (eq: EqState) => void) {
  const eq = copy(saved());
  change(eq);
  server.preferences = { ...server.preferences, [EQ_PREFERENCE_KEY]: eq };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  away = false;
  server = user({
    user_id: `user-${users++}`,
    preferences: {
      [EQ_PREFERENCE_KEY]: {
        current: bass(1),
        presetName: null,
        presets: { Old: bass(1) },
        speakers: null,
        later: { kept: true },
      },
    },
  });
  store.currentUser = copy(server);
  vi.spyOn(api, "getCurrentUserInfo").mockImplementation(async () => {
    if (away) throw new Error("away");
    return copy(server);
  });
  vi.spyOn(api, "updateUser").mockImplementation(async (_id, updates) => {
    if (away) throw new Error("away");
    server = { ...server, preferences: copy(updates.preferences!) };
    return copy(server);
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  store.currentUser = undefined;
});

it("keeps a preset whose first save failed, and saves it by itself later", async () => {
  const eq = useEqualizer();
  away = true;
  eq.setCurrent(bass(5));
  const saving = eq.savePreset("Mine");
  await vi.advanceTimersByTimeAsync(1000);
  expect(await Promise.resolve(saving)).not.toBe(true);
  expect(names()).toEqual(["Old"]);
  // the next small edit is not part of it
  eq.state.value.current.preamp = -1;
  await vi.advanceTimersByTimeAsync(1000);
  expect(Object.keys(eq.state.value.presets)).toEqual(["Old", "Mine"]);
  away = false;
  await vi.advanceTimersByTimeAsync(60_000);
  expect(names()).toEqual(["Old", "Mine"]);
  expect(saved().current.bands[0].gain).toBe(5);
  expect(saved().current.preamp).toBe(0);
  expect(eq.state.value.current.preamp).toBe(-1);
  expect(eq.unsaved.value).toBe(true);
});

it("follows what another device saves, and leaves the editor alone when nothing changed there", async () => {
  const eq = useEqualizer();
  const editing = eq.state.value.current;
  await elsewhere((s) => (s.speakers = ["a"]));
  await refreshCurrentUser();
  await vi.advanceTimersByTimeAsync(10);
  expect(eq.state.value.speakers).toEqual(["a"]);
  expect(eq.state.value.current).toBe(editing);
  await elsewhere((s) => (s.current = bass(-8)));
  await refreshCurrentUser();
  await vi.advanceTimersByTimeAsync(10);
  expect(eq.state.value.current.bands[0].gain).toBe(-8);
  // following is not a change of its own
  await vi.advanceTimersByTimeAsync(5000);
  expect(api.updateUser).not.toHaveBeenCalled();
});

it("overwrites only what was changed here", async () => {
  const eq = useEqualizer();
  // the phone saved, and this tablet has not heard of it
  await elsewhere((s) => {
    s.current = bass(-8);
    s.presets.Phone = bass(-8);
    s.presetName = "Phone";
    s.measurements = { a: { date: "2026-12-01" } };
  });
  eq.state.value.speakers = ["a"];
  await vi.advanceTimersByTimeAsync(2000);
  expect(saved()).toMatchObject({
    speakers: ["a"],
    presetName: "Phone",
    measurements: { a: { date: "2026-12-01" } },
    later: { kept: true },
  });
  expect(saved().current.bands[0].gain).toBe(-8);
  expect(names()).toEqual(["Old", "Phone"]);
});

it("never saves an edit by itself, only when asked to", async () => {
  const eq = useEqualizer();
  eq.state.value.current.preamp = -4;
  await vi.advanceTimersByTimeAsync(60_000);
  window.dispatchEvent(new Event("pagehide"));
  vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
  document.dispatchEvent(new Event("visibilitychange"));
  await vi.advanceTimersByTimeAsync(0);
  expect(api.updateUser).not.toHaveBeenCalled();
  expect(eq.unsaved.value).toBe(true);
  // something else that is saved does not take it along
  eq.state.value.speakers = ["a"];
  await vi.advanceTimersByTimeAsync(2000);
  expect(saved().speakers).toEqual(["a"]);
  expect(saved().current.preamp).toBe(0);
  expect(eq.state.value.current.preamp).toBe(-4);

  expect(await eq.saveCurrent()).toBe(true);
  expect(saved().current.preamp).toBe(-4);
  expect(eq.unsaved.value).toBe(false);
});

it("goes back to the saved EQ", async () => {
  const eq = useEqualizer();
  eq.setCurrent(bass(7), "Old");
  expect(eq.unsaved.value).toBe(true);
  eq.discard();
  expect(eq.unsaved.value).toBe(false);
  expect(eq.state.value.current.bands[0].gain).toBe(1);
  expect(eq.state.value.presetName).toBeNull();
});

it("keeps an edit when another device saves its own EQ", async () => {
  const eq = useEqualizer();
  eq.state.value.current.preamp = -4;
  await elsewhere((s) => {
    s.current = bass(-8);
    s.presets.Phone = bass(-8);
  });
  await refreshCurrentUser();
  await vi.advanceTimersByTimeAsync(10);
  expect(eq.state.value.current.preamp).toBe(-4);
  expect(Object.keys(eq.state.value.presets)).toEqual(["Old", "Phone"]);
  eq.discard();
  expect(eq.state.value.current.bands[0].gain).toBe(-8);
});

it("keeps the saved EQ on its preset when that is renamed or deleted", async () => {
  const eq = useEqualizer();
  eq.setCurrent(eq.state.value.presets.Old, "Old");
  await eq.saveCurrent();
  expect(await eq.renamePreset("Old", "New")).toBe(true);
  expect(saved().presetName).toBe("New");
  expect(eq.unsaved.value).toBe(false);
  expect(await eq.deletePreset("New")).toBe(true);
  expect(saved().presetName).toBeNull();
  expect(eq.unsaved.value).toBe(false);
});

it("sends what was still to be saved just before the page closes", async () => {
  const eq = useEqualizer();
  eq.state.value.speakers = ["a"];
  window.dispatchEvent(new Event("pagehide"));
  await vi.advanceTimersByTimeAsync(0);
  expect(saved().speakers).toEqual(["a"]);
});

it("never saves one account's EQ on another", async () => {
  const eq = useEqualizer();
  eq.state.value.current.preamp = -9;
  server = user({ user_id: "someone else", preferences: {} });
  store.currentUser = copy(server);
  await vi.advanceTimersByTimeAsync(20_000);
  expect(server.preferences).toEqual({});
});

it("gets back the presets that the first version, left open elsewhere, wrote over", async () => {
  const eq = useEqualizer();
  await elsewhere((s) => void delete (s as { v?: number }).v);
  const before = copy(saved());
  eq.setCurrent({
    ...bass(3),
    room: "a",
    taste: { bass: 2, treble: 1, warmth: 0 },
  });
  await eq.savePreset("Mine");
  const mine = copy(eq.state.value.presets.Mine);
  // it knows nothing of "Mine", or keeps it without what it does not understand
  const { room: _room, taste: _taste, ...known } = mine;
  for (const presets of [{}, { Mine: known }]) {
    server.preferences = {
      ...server.preferences,
      [EQ_PREFERENCE_KEY]: {
        ...before,
        presets: { ...before.presets, Old: bass(9), ...presets },
      },
    };
    await refreshCurrentUser();
    await vi.advanceTimersByTimeAsync(10);
    expect(eq.state.value.presets.Mine).toMatchObject({
      room: "a",
      taste: { bass: 2 },
    });
    // what was changed there counts
    expect(eq.state.value.presets.Old.bands[0].gain).toBe(9);
  }
  // one deleted here stays deleted
  expect(await eq.deletePreset("Mine")).toBe(true);
  expect(names()).toEqual(["Old"]);
  await refreshCurrentUser();
  expect(Object.keys(eq.state.value.presets)).toEqual(["Old"]);
});

it("cancels a failed pending EQ save when the user presses Undo", async () => {
  const eq = useEqualizer();
  const updateSpy = vi.mocked(api.updateUser);
  const realImpl = updateSpy.getMockImplementation()!;
  updateSpy.mockRejectedValueOnce(new Error("offline"));
  eq.state.value.current.preamp = -7;
  expect(await eq.saveCurrent()).toBe(false);
  eq.discard();
  expect(eq.state.value.current.preamp).toBe(0);
  updateSpy.mockImplementation(realImpl);
  await vi.advanceTimersByTimeAsync(60_000);
  expect(saved().current.preamp).toBe(0);
});
