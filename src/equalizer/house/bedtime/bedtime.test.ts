// Bedtime: the saved setups, tonight's choice, how each choice starts, copying and the Home
// Assistant script, and a run from start to sleep timer. Claude AI, 2026-12-20.
import { api, ConnectionState } from "@/plugins/api";
import { MediaType, QueueOption } from "@/plugins/api/interfaces";
import { store } from "@/plugins/store";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { player } from "../../../../tests/fixtures/player";
import { playerQueue } from "../../../../tests/fixtures/playerQueue";
import { queueItem } from "../../../../tests/fixtures/queueItem";
import { user } from "../../../../tests/fixtures/user";

vi.mock("@/composables/userPreferences", () => ({
  refreshCurrentUser: vi.fn(async () => true),
  setUserPreference: vi.fn(async (key: string, value: unknown) => {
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

import { stopSleepRunner } from "../sleep/run";
import { sleepStore } from "../sleep/store";
import { withSetups } from "./copy";
import {
  emptyBedtime,
  withPerson,
  nightOf,
  playRequest,
  readBedtime,
  tonight,
  tonightKnown,
  trackFrom,
  type Bedtime,
  type BedtimeChoice,
} from "./data";
import { bedtimeScriptYaml } from "./homeassistant";
import {
  playAs,
  roomsNotAllowed,
  streamingAccounts,
  wantedUser,
} from "./playas";
import { planBedtime, runBedtime } from "./run";

const choice = (
  uri: string,
  mediaType: MediaType,
  how: BedtimeChoice["how"],
  lastTrack: string | null = null,
): BedtimeChoice => ({
  uri,
  name: uri,
  mediaType,
  how,
  lastTrack,
  started: [],
});

const setup = (over: Partial<Bedtime> = {}): Bedtime => ({
  ...emptyBedtime(),
  id: "b1",
  name: "Child",
  rooms: ["kids"],
  choices: [
    choice("library://playlist/1", MediaType.PLAYLIST, "shuffle"),
    choice("library://podcast/2", MediaType.PODCAST, "continue"),
  ],
  ...over,
});

describe("saved setups", () => {
  it("leaves broken parts out, fixes a wrong start and keeps unknown fields", () => {
    const state = readBedtime({
      v: 1,
      other: true,
      setups: [
        {
          id: "x",
          name: "A",
          rooms: ["r", "r", 3],
          choices: [
            { uri: "u1", mediaType: "podcast", how: "shuffle" },
            { uri: "u2", mediaType: "track" },
            { uri: "u3", mediaType: "radio" },
            { uri: "u4", mediaType: "playlist" },
            { uri: "u5", mediaType: "album" },
          ],
          volume: 140,
          minutes: 0,
          lastNight: "nope",
        },
        { name: "no id" },
      ],
    });
    expect(state.other).toBe(true);
    const s = state.setups[0];
    expect(s.rooms).toEqual(["r"]);
    expect(s.choices.map((c) => [c.uri, c.how])).toEqual([
      ["u1", "continue"],
      ["u3", "start"],
      ["u4", "new"],
    ]);
    expect(s.volume).toBe(100);
    expect(s.minutes).toBeNull();
    expect(s.lastNight).toBeNull();
    expect(state.setups).toHaveLength(1);
  });

  it("reads who it plays as, the age, the suggestions and the rooms' people", () => {
    const state = readBedtime({
      v: 1,
      people: { r1: "u1", r2: "", r3: 4 },
      setups: [
        { id: "a", playAs: "u2", age: 40, suggest: { list: [{ key: "k" }] } },
        { id: "b", playAs: "", suggest: "x" },
      ],
    });
    expect(state.people).toEqual({ r1: "u1" });
    expect(state.setups[0]).toMatchObject({ playAs: "u2", age: 16 });
    expect(state.setups[0].suggest.list).toEqual([]);
    expect(state.setups[1]).toMatchObject({ playAs: null, age: 7 });
    expect(state.setups[1].suggest).toMatchObject({ at: 0, turn: 0 });
  });

  it("sets and clears a room's person", () => {
    expect(withPerson({ a: "u1" }, { room: "b", user: "u2" })).toEqual({
      a: "u1",
      b: "u2",
    });
    expect(withPerson({ a: "u1" }, { room: "a", user: null })).toEqual({});
    expect(withPerson({ a: "u1" }, null)).toEqual({ a: "u1" });
  });
});

describe("who it plays as", () => {
  it("takes the setup's own user, else the first room that has a person", () => {
    const people = { hall: "u-hall", kids: "u-kids" };
    expect(wantedUser({ playAs: "u-x", rooms: ["kids"] }, people)).toBe("u-x");
    expect(
      wantedUser({ playAs: null, rooms: ["den", "kids", "hall"] }, people),
    ).toBe("u-kids");
    expect(wantedUser({ playAs: null, rooms: ["den"] }, people)).toBeNull();
  });

  it("plays as another user only with the scope, else as the signed-in user", () => {
    expect(playAs("u2", "u1", true)).toEqual({ user: "u2", blocked: false });
    expect(playAs("u2", "u1", false)).toEqual({ user: null, blocked: true });
    expect(playAs("u1", "u1", false)).toEqual({ user: null, blocked: false });
    expect(playAs(null, "u1", true)).toEqual({ user: null, blocked: false });
  });

  it("knows the rooms a user may not use and their streaming accounts", () => {
    expect(roomsNotAllowed({ player_filter: [] }, ["a"])).toEqual([]);
    expect(roomsNotAllowed({ player_filter: ["a"] }, ["a", "b"])).toEqual([
      "b",
    ]);
    expect(
      streamingAccounts(
        { provider_filter: ["builtin", "svc--one", "files--two"] },
        new Set(["svc"]),
      ),
    ).toEqual(["svc--one"]);
  });
});

describe("tonight's choice", () => {
  const evening = new Date(2026, 0, 10, 19, 30);
  const nextEvening = new Date(2026, 0, 11, 19, 30);
  it("counts the small hours as the evening before", () => {
    expect(nightOf(new Date(2026, 0, 11, 1, 0))).toBe(nightOf(evening));
    expect(nightOf(nextEvening)).not.toBe(nightOf(evening));
  });
  it("is the first without rotation", () => {
    expect(
      tonight(setup({ last: 1, lastNight: nightOf(evening) }), nextEvening),
    ).toBe(0);
  });
  it("takes turns night by night and stays the same within a night", () => {
    const b = setup({ order: "rotate", last: 0, lastNight: nightOf(evening) });
    expect(tonight(b, evening)).toBe(0);
    expect(tonight(b, nextEvening)).toBe(1);
    expect(tonight({ ...b, last: 1 }, nextEvening)).toBe(0);
    expect(tonight({ ...b, lastNight: null }, evening)).toBe(0);
  });
  it("draws a random one on a new night that is not last night's", () => {
    const three = setup({
      order: "random",
      last: 1,
      lastNight: nightOf(evening),
      choices: [
        choice("a", MediaType.PLAYLIST, "new"),
        choice("b", MediaType.PLAYLIST, "new"),
        choice("c", MediaType.PLAYLIST, "new"),
      ],
    });
    expect(tonightKnown(three, evening)).toBe(1);
    expect(tonight(three, evening, () => 0.99)).toBe(1);
    expect(tonightKnown(three, nextEvening)).toBeNull();
    expect(tonight(three, nextEvening, () => 0)).toBe(0);
    expect(tonight(three, nextEvening, () => 0.99)).toBe(2);
  });
  it("reads an older app's rotation as taking turns", () => {
    const s = readBedtime({ setups: [{ id: "a", rotate: true }] }).setups[0];
    expect(s.order).toBe("rotate");
    const r = readBedtime({ setups: [{ id: "a", order: "random" }] }).setups[0];
    expect([r.order, r.rotate]).toEqual(["random", true]);
  });
});

describe("how a choice starts", () => {
  const list = "library://playlist/1";
  const current = {
    origin: {
      container: { uri: list } as never,
      provider_instance: null,
      item_id: null,
    },
    media_item: { uri: "library://track/7" } as never,
  };
  it("shuffles, starts over or goes on from the track it was at", () => {
    expect(
      playRequest(choice(list, MediaType.PLAYLIST, "shuffle"), null),
    ).toEqual({
      uri: list,
      shuffle: true,
    });
    expect(
      playRequest(choice(list, MediaType.PLAYLIST, "start"), current),
    ).toEqual({
      uri: list,
      shuffle: false,
    });
    expect(
      playRequest(choice(list, MediaType.PLAYLIST, "continue"), current),
    ).toEqual({
      uri: list,
      shuffle: false,
      startItem: "library://track/7",
    });
    expect(
      playRequest(
        choice(list, MediaType.PLAYLIST, "continue", "library://track/3"),
        null,
      ),
    ).toMatchObject({ startItem: "library://track/3" });
  });
  it("starts something new at the chosen track or episode, else shuffled", () => {
    const fresh = choice(list, MediaType.PLAYLIST, "new");
    expect(playRequest(fresh, current, "library://track/4")).toEqual({
      uri: list,
      shuffle: false,
      startItem: "library://track/4",
    });
    expect(playRequest(fresh, current)).toEqual({ uri: list, shuffle: true });
    expect(
      playRequest(choice("p", MediaType.PODCAST, "new"), null, "ep-uri"),
    ).toEqual({ uri: "p", startItem: "ep-uri" });
    expect(playRequest(choice("p", MediaType.PODCAST, "new"), null)).toEqual({
      uri: "p",
    });
  });
  it("only takes the track when the queue plays from that choice", () => {
    expect(
      trackFrom(choice("other", MediaType.PLAYLIST, "continue"), current),
    ).toBeNull();
  });
  it("lets Music Assistant pick a podcast's next episode, or asks for the newest", () => {
    expect(
      playRequest(choice("p", MediaType.PODCAST, "continue"), null),
    ).toEqual({ uri: "p" });
    expect(playRequest(choice("p", MediaType.PODCAST, "start"), null)).toEqual({
      uri: "p",
      startItem: "latest",
    });
  });
});

describe("copying to another user", () => {
  it("adds the setups, replaces one with the same id and keeps the rest", () => {
    const theirs = {
      v: 1,
      setups: [setup({ id: "b1", name: "Old" }), setup({ id: "b2" })],
    };
    const next = withSetups(theirs, [
      setup({ id: "b1", name: "New", lastNight: "2026-01-01" }),
    ]);
    const read = readBedtime(next);
    expect(next.v).toBe(1);
    expect(read.setups.map((s) => [s.id, s.name])).toEqual([
      ["b2", "Child"],
      ["b1", "New"],
    ]);
    expect(read.setups[1].lastNight).toBeNull();
  });

  it("adds the rooms' people without dropping theirs", () => {
    const next = withSetups({ v: 1, people: { a: "u1" } }, [], { b: "u2" });
    expect(readBedtime(next).people).toEqual({ a: "u1", b: "u2" });
  });
});

describe("the Home Assistant script", () => {
  it("groups, sets the volume, plays tonight's choice and starts the sleep timer", () => {
    const yaml = bedtimeScriptYaml({
      setup: setup({
        rooms: ["kids", "hall"],
        volume: 15,
        minutes: 30,
        order: "rotate",
      }),
      canGroup: () => true,
      nameOf: (id) => id,
      alias: "Bedtime",
    });
    expect(yaml).toContain("players/cmd/set_members");
    expect(yaml).toContain('player_ids_to_add: ["hall"]');
    expect(yaml).toContain("volume_level: 15");
    expect(yaml).toContain('{ uri: "library://playlist/1", shuffle: true }');
    expect(yaml).toContain('{ uri: "library://podcast/2" }');
    expect(yaml).toContain("now().date().toordinal() % 2");
    expect(yaml).toContain("players/sleep_timer/set");
    expect(yaml).toContain("seconds: 1800");
    expect(yaml).not.toMatch(/\t/);
    expect(yaml).not.toContain("user:");
  });

  it("picks a random choice when the setup does", () => {
    const yaml = bedtimeScriptYaml({
      setup: setup({ order: "random" }),
      canGroup: () => true,
      nameOf: (id) => id,
      alias: "Bedtime",
    });
    expect(yaml).toContain("(range(2) | random)");
  });

  it("plays as the user when it has one", () => {
    const yaml = bedtimeScriptYaml({
      setup: setup(),
      canGroup: () => true,
      nameOf: (id) => id,
      alias: "Bedtime",
      user: "child-id",
    });
    expect(yaml).toContain('user: "child-id"');
  });
});

describe("a run", () => {
  beforeEach(() => {
    store.currentUser = user({ preferences: {} });
    api.state.value = ConnectionState.INITIALIZED;
    api.players.kids = player({
      player_id: "kids",
      name: "Kids",
      volume_level: 50,
    });
    api.queues.kids = playerQueue({
      queue_id: "kids",
      current_item: {
        ...queueItem(),
        origin: {
          container: { uri: "library://playlist/1" } as never,
          provider_instance: null,
          item_id: null,
        },
        media_item: {
          ...queueItem().media_item,
          uri: "library://track/9",
        } as never,
      },
    });
    vi.spyOn(api, "playerCommandVolumeSet").mockResolvedValue(
      undefined as never,
    );
    vi.spyOn(api, "playMedia").mockResolvedValue();
    vi.spyOn(api, "setSleepTimer").mockResolvedValue(Date.now() / 1000 + 1200);
  });
  afterEach(() => {
    stopSleepRunner();
    delete api.players.kids;
    delete api.queues.kids;
    store.currentUser = undefined;
    sleepStore.state.value = { timers: [] };
    vi.restoreAllMocks();
  });

  it("sets the volume, plays where it stopped and starts the timer with that volume", async () => {
    const b = setup({
      volume: 12,
      minutes: 20,
      choices: [choice("library://playlist/1", MediaType.PLAYLIST, "continue")],
    });
    const result = await runBedtime(
      b,
      0,
      planBedtime(b, api.players),
      (id) => id,
    );
    expect(api.playerCommandVolumeSet).toHaveBeenCalledWith("kids", 12);
    expect(api.playMedia).toHaveBeenCalledWith(
      "library://playlist/1",
      QueueOption.REPLACE,
      expect.objectContaining({
        queue_id: "kids",
        shuffle: false,
        start_item: "library://track/9",
      }),
    );
    expect(api.setSleepTimer).toHaveBeenCalledWith("kids", 1200);
    expect(sleepStore.state.value.timers[0].rooms).toEqual([
      { playerId: "kids", before: 12 },
    ]);
    expect(result).toMatchObject({
      failed: [],
      lastTrack: "library://track/9",
    });
    expect(result.endsAt).not.toBeNull();
  });

  it("starts something new and adds the top of the list after its end", async () => {
    const send = vi.spyOn(api, "sendCommand").mockResolvedValue(undefined);
    const b = setup({
      minutes: null,
      choices: [choice("library://playlist/1", MediaType.PLAYLIST, "new")],
    });
    const result = await runBedtime(
      b,
      0,
      planBedtime(b, api.players),
      (id) => id,
      "child",
      { start: "t3", wrap: ["t1", "t2"] },
    );
    expect(send).toHaveBeenNthCalledWith(
      1,
      "player_queues/play_media",
      expect.objectContaining({
        media: "library://playlist/1",
        option: QueueOption.REPLACE,
        shuffle: false,
        start_item: "t3",
        user: "child",
      }),
      { suppressGlobalError: true },
    );
    expect(send).toHaveBeenNthCalledWith(
      2,
      "player_queues/play_media",
      expect.objectContaining({
        media: ["t1", "t2"],
        option: QueueOption.ADD,
        user: "child",
      }),
      { suppressGlobalError: true },
    );
    expect(result.started).toBe("t3");
  });

  it("plays shuffled when the new start is not found", async () => {
    vi.mocked(api.playMedia)
      .mockRejectedValueOnce(new Error("nothing to play"))
      .mockResolvedValue();
    const b = setup({
      minutes: null,
      choices: [choice("library://playlist/1", MediaType.PLAYLIST, "new")],
    });
    const result = await runBedtime(
      b,
      0,
      planBedtime(b, api.players),
      (id) => id,
      null,
      { start: "gone", wrap: ["t1"] },
    );
    expect(api.playMedia).toHaveBeenCalledTimes(2);
    expect(api.playMedia).toHaveBeenLastCalledWith(
      "library://playlist/1",
      QueueOption.REPLACE,
      expect.objectContaining({ shuffle: true }),
    );
    expect(result).toMatchObject({ failed: [], started: null });
  });

  it("plays for another user with the argument user", async () => {
    const send = vi.spyOn(api, "sendCommand").mockResolvedValue(undefined);
    const b = setup({
      minutes: null,
      choices: [choice("library://playlist/1", MediaType.PLAYLIST, "shuffle")],
    });
    await runBedtime(b, 0, planBedtime(b, api.players), (id) => id, "child");
    expect(api.playMedia).not.toHaveBeenCalled();
    expect(send).toHaveBeenCalledWith(
      "player_queues/play_media",
      expect.objectContaining({
        queue_id: "kids",
        media: "library://playlist/1",
        option: QueueOption.REPLACE,
        shuffle: true,
        user: "child",
      }),
      { suppressGlobalError: true },
    );
  });
});
