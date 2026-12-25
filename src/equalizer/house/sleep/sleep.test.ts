// The sleep timer: the fade, the record and what the runner does. Claude AI, 2026-12-20.
import { api, ConnectionState } from "@/plugins/api";
import { PlaybackState } from "@/plugins/api/interfaces";
import { store } from "@/plugins/store";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { player } from "../../../../tests/fixtures/player";
import { user } from "../../../../tests/fixtures/user";

const saved: { value: unknown } = { value: undefined };
vi.mock("@/composables/userPreferences", () => ({
  refreshCurrentUser: vi.fn(async () => true),
  setUserPreference: vi.fn(async (key: string, value: unknown) => {
    saved.value = value;
    if (store.currentUser)
      store.currentUser.preferences = {
        ...store.currentUser.preferences,
        [key]: value,
      };
    return true;
  }),
}));
vi.mock("vue-sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}));

import { sleepTick, startSleep, stopSleep, stopSleepRunner } from "./run";
import { sleepStore } from "./store";
import {
  cleanMinutes,
  fadeMinutes,
  nextSleepStep,
  readSleep,
  roomsToFade,
  timerOwner,
  volumeAt,
  type SleepRecord,
} from "./timer";

const MIN = 60_000;

describe("the fade", () => {
  it("is a third of the time, between one and ten minutes", () => {
    expect(fadeMinutes(15)).toBe(5);
    expect(fadeMinutes(30)).toBe(10);
    expect(fadeMinutes(60)).toBe(10);
    expect(fadeMinutes(2)).toBe(1);
  });
  it("keeps the volume until it starts and ends at 0", () => {
    const rec: SleepRecord = {
      playerId: "a",
      endsAt: 100 * MIN,
      fade: 10,
      startedAt: 0,
      rooms: [],
    };
    expect(volumeAt(40, rec, 80 * MIN)).toBe(40);
    expect(volumeAt(40, rec, 95 * MIN)).toBe(20);
    expect(volumeAt(40, rec, 100 * MIN)).toBe(0);
  });
  it("takes minutes typed by hand within reason", () => {
    expect(cleanMinutes("20")).toBe(20);
    expect(cleanMinutes(0)).toBe(1);
    expect(cleanMinutes(999)).toBe(240);
    expect(cleanMinutes("x")).toBeNull();
  });
});

describe("the record", () => {
  it("leaves broken entries out and keeps unknown fields", () => {
    const state = readSleep({
      v: 1,
      extra: 1,
      timers: [
        {
          playerId: "a",
          endsAt: 5,
          fade: 2,
          rooms: [{ playerId: "a", before: 30 }],
        },
        { playerId: "a", endsAt: 6 },
        { endsAt: 3 },
        { playerId: "b", endsAt: "x" },
      ],
    });
    expect(state.extra).toBe(1);
    expect(state.timers).toHaveLength(1);
    expect(state.timers[0].rooms[0].before).toBe(30);
  });
});

describe("speakers", () => {
  const players = {
    lead: player({
      player_id: "lead",
      group_members: ["lead", "member"],
      volume_level: 30,
    }),
    member: player({
      player_id: "member",
      synced_to: "lead",
      volume_level: 20,
    }),
    fixed: player({ player_id: "fixed", volume_control: "none" }),
  };
  it("finds the player that holds the timer", () => {
    expect(timerOwner("member", players)).toBe("lead");
    expect(timerOwner("lead", players)).toBe("lead");
  });
  it("fades every speaker of a group that has its own volume", () => {
    expect(roomsToFade("lead", players)).toEqual([
      { playerId: "lead", before: 30 },
      { playerId: "member", before: 20 },
    ]);
    expect(roomsToFade("fixed", players)).toEqual([]);
  });
});

describe("what happens next", () => {
  const rec: SleepRecord = {
    playerId: "a",
    endsAt: 100 * MIN,
    fade: 10,
    startedAt: 0,
    rooms: [{ playerId: "a", before: 40 }],
  };
  const at = (expires: number | null, playing = true) => ({
    a: player({
      player_id: "a",
      sleep_timer_expires_at: expires === null ? null : expires / 1000,
      playback_state: playing ? PlaybackState.PLAYING : PlaybackState.IDLE,
    }),
  });
  it("waits, then fades while the server's timer is ours", () => {
    expect(nextSleepStep(rec, at(100 * MIN), 50 * MIN).kind).toBe("wait");
    expect(nextSleepStep(rec, at(100 * MIN), 95 * MIN)).toEqual({
      kind: "fade",
      volumes: [{ playerId: "a", volume: 20 }],
    });
  });
  it("puts the volume back when the timer ended or was taken off", () => {
    expect(nextSleepStep(rec, at(null, false), 101 * MIN).kind).toBe("restore");
    expect(nextSleepStep(rec, at(null, true), 50 * MIN).kind).toBe("restore");
  });
  it("gives a new timer a moment to reach the player", () => {
    const fresh = { ...rec, startedAt: 49 * MIN };
    expect(nextSleepStep(fresh, at(null, true), 49 * MIN + 5000).kind).toBe(
      "wait",
    );
    expect(nextSleepStep(fresh, at(null, true), 50 * MIN).kind).toBe("restore");
  });
  it("leaves the volume when something new plays after the end, or another timer runs", () => {
    expect(nextSleepStep(rec, at(null, true), 110 * MIN).kind).toBe("drop");
    expect(nextSleepStep(rec, at(200 * MIN), 50 * MIN).kind).toBe("drop");
  });
});

describe("the runner", () => {
  const NOW = 1_000 * MIN;
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    store.currentUser = user({ preferences: {} });
    api.state.value = ConnectionState.INITIALIZED;
    api.players.a = player({
      player_id: "a",
      volume_level: 40,
      playback_state: PlaybackState.PLAYING,
    });
    vi.spyOn(api, "setSleepTimer").mockImplementation(async (_id, s) => {
      const at = (Date.now() + (s ?? 0) * 1000) / 1000;
      api.players.a.sleep_timer_expires_at = at;
      return at;
    });
    vi.spyOn(api, "clearSleepTimer").mockImplementation(async () => {
      api.players.a.sleep_timer_expires_at = null;
    });
    vi.spyOn(api, "playerCommandVolumeSet").mockImplementation(
      async (id, v) => {
        api.players[id].volume_level = v;
      },
    );
  });
  afterEach(() => {
    stopSleepRunner();
    delete api.players.a;
    store.currentUser = undefined;
    sleepStore.state.value = { timers: [] };
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("fades over the last minutes and puts the volume back after the stop", async () => {
    await startSleep("a", 30);
    expect(api.setSleepTimer).toHaveBeenCalledWith("a", 1800);
    expect(sleepStore.state.value.timers[0]).toMatchObject({ fade: 10 });
    await sleepTick(NOW + 25 * MIN);
    expect(api.players.a.volume_level).toBe(20);
    // the server stops it
    api.players.a.sleep_timer_expires_at = null;
    api.players.a.playback_state = PlaybackState.IDLE;
    await sleepTick(NOW + 31 * MIN);
    expect(api.players.a.volume_level).toBe(40);
    expect(sleepStore.state.value.timers).toEqual([]);
  });

  it("leaves a speaker alone that someone turned up during the fade", async () => {
    await startSleep("a", 30);
    await sleepTick(NOW + 25 * MIN);
    api.players.a.volume_level = 35;
    await sleepTick(NOW + 26 * MIN);
    expect(api.players.a.volume_level).toBe(35);
  });

  it("keeps the volume from before when it is started again during the fade", async () => {
    await startSleep("a", 30);
    await sleepTick(NOW + 25 * MIN);
    vi.setSystemTime(NOW + 25 * MIN);
    await startSleep("a", 15);
    expect(sleepStore.state.value.timers[0].rooms[0].before).toBe(40);
  });

  it("stopping it before the fade leaves a volume changed by hand", async () => {
    await startSleep("a", 30);
    api.players.a.volume_level = 30;
    await stopSleep("a");
    expect(api.players.a.volume_level).toBe(30);
    expect(sleepStore.state.value.timers).toEqual([]);
  });

  it("a new timer with a volume does not take the volume of a record of an old timer", async () => {
    await startSleep("a", 30);
    api.players.a.sleep_timer_expires_at = null;
    api.players.a.volume_level = 55;
    vi.setSystemTime(NOW + 60 * MIN);
    await startSleep("a", 30, { volume: 55 });
    expect(sleepStore.state.value.timers[0].rooms[0].before).toBe(55);
    api.players.a.volume_level = 20;
    await startSleep("a", 30);
    expect(sleepStore.state.value.timers[0].rooms[0].before).toBe(20);
  });

  it("stopping it puts the volume back at once", async () => {
    await startSleep("a", 30);
    await sleepTick(NOW + 25 * MIN);
    vi.setSystemTime(NOW + 25 * MIN);
    await stopSleep("a");
    expect(api.clearSleepTimer).toHaveBeenCalledWith("a");
    expect(api.players.a.volume_level).toBe(40);
    expect(sleepStore.state.value.timers).toEqual([]);
  });

  it("never restores a stale timer hours or days later, or one that never faded", async () => {
    // 3 days old record, speaker idle at 8
    sleepStore.state.value = {
      timers: [
        {
          playerId: "a",
          endsAt: NOW - 3 * 24 * 60 * MIN,
          fade: 10,
          startedAt: NOW - 3 * 24 * 60 * MIN - 30 * MIN,
          rooms: [{ playerId: "a", before: 60, lastSet: 0 }],
        },
      ],
    };
    api.players.a.sleep_timer_expires_at = null;
    api.players.a.playback_state = PlaybackState.IDLE;
    api.players.a.volume_level = 8;
    await sleepTick(NOW);
    expect(api.players.a.volume_level).toBe(8);
    expect(sleepStore.state.value.timers).toEqual([]);

    // timer ended 5 min ago while no browser faded it
    sleepStore.state.value = {
      timers: [
        {
          playerId: "a",
          endsAt: NOW - 5 * MIN,
          fade: 10,
          startedAt: NOW - 35 * MIN,
          rooms: [{ playerId: "a", before: 60 }],
        },
      ],
    };
    api.players.a.volume_level = 15;
    await sleepTick(NOW);
    expect(api.players.a.volume_level).toBe(15);
    expect(sleepStore.state.value.timers).toEqual([]);
  });

  it("respects a single step down by hand during the fade and waits for an offline speaker", async () => {
    await startSleep("a", 30);
    await sleepTick(NOW + 25 * MIN);
    expect(api.players.a.volume_level).toBe(20);
    // user turns it down to 5 by hand: fade must not turn it back up to 16 or 40
    api.players.a.volume_level = 5;
    await sleepTick(NOW + 26 * MIN);
    expect(api.players.a.volume_level).toBe(5);
    api.players.a.sleep_timer_expires_at = null;
    api.players.a.playback_state = PlaybackState.IDLE;
    await sleepTick(NOW + 31 * MIN);
    expect(api.players.a.volume_level).toBe(5);

    // offline at timer end, then reconnects a minute later
    api.players.a.volume_level = 40;
    api.players.a.playback_state = PlaybackState.PLAYING;
    await startSleep("a", 30);
    await sleepTick(NOW + 25 * MIN);
    expect(api.players.a.volume_level).toBe(20);
    api.players.a.sleep_timer_expires_at = null;
    api.players.a.playback_state = PlaybackState.IDLE;
    api.players.a.available = false;
    await sleepTick(NOW + 31 * MIN);
    expect(sleepStore.state.value.timers).toHaveLength(1);
    api.players.a.available = true;
    await sleepTick(NOW + 32 * MIN);
    expect(api.players.a.volume_level).toBe(40);
    expect(sleepStore.state.value.timers).toEqual([]);
  });
});
