import type { DSPConfig, User } from "@/plugins/api/interfaces";
import { PlaybackState } from "@/plugins/api/interfaces";
import { api } from "@/plugins/api";
import { store } from "@/plugins/store";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { player } from "../../../tests/fixtures/player";
import { user } from "../../../tests/fixtures/user";
import { sameChain, saveDsp } from "../applyEq";
import {
  bareSpeaker,
  restorePendingDsp,
  wakeSpeaker,
} from "../measure/session";
import { emptyModel } from "../model";
import { NO_CHAIN } from "./chain";
import { addVersion, packRooms, readRooms } from "./roomData";
import { ROOMS_PREFERENCE_KEY, useRooms } from "./useRooms";

const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const config = (output_gain: number): DSPConfig => ({
  enabled: true,
  input_gain: 0,
  output_gain,
  filters: [],
});
const version = (n: number) => ({
  date: `2026-01-0${n}`,
  model: emptyModel(),
  chain: NO_CHAIN,
});

describe("saving rooms", () => {
  let server: User;
  beforeEach(() => {
    server = user({ preferences: {} });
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
  const onServer = () =>
    readRooms(server.preferences![ROOMS_PREFERENCE_KEY]).rooms.a;

  it("adds to what another device saved meanwhile", async () => {
    const { updateRoom } = useRooms();
    expect(await updateRoom("a", (r) => addVersion(r, version(1)).room)).toBe(
      true,
    );
    // another device adds one; this page has not heard of it
    const theirs = readRooms(server.preferences![ROOMS_PREFERENCE_KEY]);
    theirs.rooms.a = addVersion(theirs.rooms.a, version(2)).room;
    server.preferences![ROOMS_PREFERENCE_KEY] = copy(packRooms(theirs));
    await Promise.all([
      updateRoom("a", (r) => addVersion(r, version(3)).room),
      updateRoom("a", (r) => addVersion(r, version(4)).room),
    ]);
    expect(onServer().versions.map((v) => v.n)).toEqual([1, 2, 3, 4]);
  });

  it("says so when it cannot save, and loses nothing that was there", async () => {
    vi.useFakeTimers();
    const { updateRoom, room } = useRooms();
    await updateRoom("a", (r) => addVersion(r, version(1)).room);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.spyOn(api, "updateUser").mockRejectedValue(new Error("away"));
    const saving = updateRoom("a", (r) => addVersion(r, version(2)).room);
    await vi.runAllTimersAsync();
    expect(await saving).toBe(false);
    expect(onServer().versions).toHaveLength(1);
    expect(room("a").versions).toHaveLength(1);
    vi.useRealTimers();
  });

  it("does not write over what a newer app saved in another format", async () => {
    const theirs = { v: 2, rooms: { a: { something: "new" } } };
    server.preferences = { [ROOMS_PREFERENCE_KEY]: theirs };
    const { updateRoom } = useRooms();
    expect(await updateRoom("a", (r) => addVersion(r, version(1)).room)).toBe(
      false,
    );
    expect(api.updateUser).not.toHaveBeenCalled();
    expect(server.preferences![ROOMS_PREFERENCE_KEY]).toEqual(theirs);
  });
});

describe("saving a speaker's DSP", () => {
  afterEach(() => vi.restoreAllMocks());

  it("puts the old one back when the new one did not arrive", async () => {
    let held = config(0);
    const save = vi
      .spyOn(api, "saveDSPConfig")
      .mockImplementation(async (_id, c) => (held = c));
    vi.spyOn(api, "getDSPConfig").mockImplementation(async () => held);
    await saveDsp("a", config(-2), config(0));
    expect(held.output_gain).toBe(-2);

    vi.spyOn(api, "getDSPConfig").mockResolvedValueOnce(config(-9));
    await expect(saveDsp("a", config(-4), config(-2))).rejects.toThrow();
    expect(held.output_gain).toBe(-2);

    save.mockRejectedValueOnce(new Error("no"));
    await expect(saveDsp("a", config(-5), config(-2))).rejects.toThrow("no");
    expect(held.output_gain).toBe(-2);
  });

  it("compares filters in order, whatever defaults the server adds", () => {
    const a = {
      ...config(0),
      filters: [
        { type: "safety_limiter", enabled: true, ceiling: -1 },
        { type: "gain", enabled: true, gain: 2 },
      ],
    } as unknown as DSPConfig;
    const b = copy(a) as DSPConfig;
    Object.assign(b.filters[0], { extra: "default" });
    expect(sameChain(a, b)).toBe(true);
    expect(sameChain(a, { ...b, filters: [...b.filters].reverse() })).toBe(
      false,
    );
    expect(sameChain(a, { ...b, filters: b.filters.slice(1) })).toBe(false);
  });
});

describe("the speaker between positions", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    api.players.a = player({
      player_id: "a",
      playback_state: PlaybackState.IDLE,
    });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    delete api.players.a;
  });
  const setState = (s: PlaybackState) => {
    api.players.a.playback_state = s;
  };

  it("is woken with silence and left paused, not stopped", async () => {
    const play = vi.spyOn(api, "playMedia").mockImplementation(async () => {
      setTimeout(() => setState(PlaybackState.PLAYING), 2000);
    });
    const pause = vi
      .spyOn(api, "playerCommandPause")
      .mockImplementation(async () => setState(PlaybackState.PAUSED));
    const stop = vi.spyOn(api, "queueCommandStop").mockResolvedValue();
    const waking = wakeSpeaker("a");
    await vi.advanceTimersByTimeAsync(6000);
    expect(pause).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(6000);
    await waking;
    expect(String(play.mock.calls[0][0])).toContain("room-silence");
    expect(pause).toHaveBeenCalledOnce();
    expect(stop).not.toHaveBeenCalled();
  });

  it("is stopped when it plays on after the pause, or never starts", async () => {
    vi.spyOn(api, "playMedia").mockImplementation(async () =>
      setState(PlaybackState.PLAYING),
    );
    vi.spyOn(api, "playerCommandPause").mockResolvedValue();
    const stop = vi
      .spyOn(api, "queueCommandStop")
      .mockImplementation(async () => setState(PlaybackState.IDLE));
    const waking = wakeSpeaker("a");
    await vi.advanceTimersByTimeAsync(20_000);
    await waking;
    expect(stop).toHaveBeenCalledOnce();

    vi.spyOn(api, "playMedia").mockResolvedValue();
    const failing = expect(wakeSpeaker("a")).rejects.toThrow();
    await vi.advanceTimersByTimeAsync(30_000);
    await failing;
    expect(stop).toHaveBeenCalledTimes(2);
  });
});

describe("the speaker measured as it is", () => {
  const own = {
    ...config(0),
    filters: [
      { type: "tone_control", enabled: true, bass_level: 5 },
      { type: "safety_limiter", enabled: true, ceiling: -1 },
    ],
  } as unknown as DSPConfig;
  let held: DSPConfig;
  let order: string[];
  beforeEach(() => {
    held = copy(own);
    order = [];
    api.players.a = player({
      player_id: "a",
      playback_state: PlaybackState.PLAYING,
    });
    vi.spyOn(api, "getDSPConfig").mockImplementation(async () => held);
    vi.spyOn(api, "saveDSPConfig").mockImplementation(async (_id, c) => {
      order.push("save");
      return (held = copy(c));
    });
    vi.spyOn(api, "queueCommandStop").mockImplementation(async () => {
      order.push("stop");
      api.players.a.playback_state = PlaybackState.IDLE;
    });
  });
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    delete api.players.a;
  });

  it("is silenced first, stripped once, and put back exactly", async () => {
    const bare = await bareSpeaker("a");
    expect(order).toEqual(["stop", "save"]);
    expect(held.filters.map((f) => f.enabled)).toEqual([false, true]);
    expect(localStorage.getItem("sp-eq-measure-dsp")).toContain("tone_control");
    await bare.restore();
    expect(held).toEqual(own);
    expect(localStorage.getItem("sp-eq-measure-dsp")).toBeNull();
  });

  it("is left alone when nothing shapes its sound", async () => {
    held = config(0);
    await (await bareSpeaker("a")).restore();
    expect(order).toEqual(["stop"]);
  });
});

describe("an unfinished measurement", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });
  it("is put back under the same key as before", async () => {
    localStorage.setItem(
      "sp-eq-measure-dsp",
      JSON.stringify({ playerId: "a", config: config(-3) }),
    );
    // it plays without filters, as the measurement left it
    vi.spyOn(api, "getDSPConfig").mockResolvedValue(config(0));
    const save = vi.spyOn(api, "saveDSPConfig").mockResolvedValue(config(-3));
    expect(await restorePendingDsp()).toBe("a");
    expect(save).toHaveBeenCalledWith("a", config(-3));
    expect(localStorage.getItem("sp-eq-measure-dsp")).toBeNull();
  });
});
