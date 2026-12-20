// Scenes: what is saved, the order a run takes and what it skips, and the Home Assistant script.
// Claude AI, 2026-12-20.
import { api } from "@/plugins/api";
import {
  MediaType,
  PlaybackState,
  QueueOption,
  type DSPConfig,
} from "@/plugins/api/interfaces";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { player } from "../../../../tests/fixtures/player";
import { playerQueue } from "../../../../tests/fixtures/playerQueue";
import { queueItem } from "../../../../tests/fixtures/queueItem";
import { user } from "../../../../tests/fixtures/user";
import { store } from "@/plugins/store";
import { emptyModel } from "../../model";
import type { Room } from "../../rooms/roomData";
import { NO_CHAIN } from "../../rooms/chain";
import {
  packScenes,
  presetKey,
  readScenes,
  unusedPresets,
  type Scene,
} from "./data";
import { sceneScriptYaml, scriptPlan } from "./homeassistant";
import { planScene, roomLimit, runScene, takeovers } from "./run";

const { putOn, activeEq, isEvening } = vi.hoisted(() => ({
  putOn: vi.fn(async (_id: string) => {}),
  activeEq: vi.fn(() => ({ kind: "flat" }) as const),
  isEvening: vi.fn(() => false),
}));
vi.mock("../../rooms/applyRoom", () => ({ putOn }));
vi.mock("../../rooms/activeVersion", () => ({
  activeEq,
  versionModel: () => emptyModel(),
}));
vi.mock("../../evening/layer", () => ({ isEvening }));

const scene = (part: Partial<Scene> = {}): Scene => ({
  id: "s1",
  name: "Morning",
  rooms: [
    { playerId: "kitchen", volume: 30, version: "v1" },
    { playerId: "office", volume: null, version: null },
  ],
  together: false,
  source: {
    uri: "library://playlist/1",
    name: "Mix",
    mediaType: MediaType.PLAYLIST,
  },
  shuffle: true,
  stopOthers: false,
  ...part,
});
const room = (id: string): Room => ({
  counter: 1,
  measurements: [],
  versions: [
    { id, n: 1, date: "2026-01-01", model: emptyModel(), chain: NO_CHAIN },
  ],
});

describe("saved scenes", () => {
  it("reads what is saved, drops what is broken and keeps unknown fields", () => {
    const state = readScenes({
      v: 1,
      later: { x: 1 },
      presets: { "kitchen:v1": "p1", bad: 3 },
      scenes: [
        {
          id: "a",
          name: "A",
          extra: true,
          rooms: [
            { playerId: "kitchen", volume: 140, version: "", own: 1 },
            { playerId: "kitchen", volume: 10 },
            { volume: 10 },
          ],
          source: { uri: "x://1", mediaType: "nonsense" },
          together: "yes",
        },
        { name: "no id" },
      ],
    });
    expect(state.scenes).toHaveLength(1);
    const [a] = state.scenes;
    expect(a.extra).toBe(true);
    expect(a.rooms).toEqual([
      { playerId: "kitchen", volume: 100, version: null, own: 1 },
    ]);
    expect(a.source).toEqual({
      uri: "x://1",
      name: "x://1",
      mediaType: "unknown",
    });
    expect(a.together).toBe(false);
    expect(state.presets).toEqual({ "kitchen:v1": "p1" });
    expect(packScenes(state)).toMatchObject({ v: 1, later: { x: 1 } });
  });

  it("starts empty from nothing and knows which presets no scene uses", () => {
    expect(readScenes(undefined)).toEqual({ scenes: [], presets: {} });
    const state = {
      scenes: [scene()],
      presets: { "kitchen:v1": "p1", "office:v9": "p2" },
    };
    expect(unusedPresets(state)).toEqual(["office:v9"]);
    expect(presetKey("a", "b")).toBe("a:b");
  });
});

describe("running a scene", () => {
  const calls: string[] = [];
  beforeEach(() => {
    calls.length = 0;
    for (const id of ["kitchen", "office", "garden", "den"])
      api.players[id] = player({ player_id: id, name: id });
    api.players.kitchen.can_group_with = ["office"];
    const log =
      (name: string) =>
      async (...args: unknown[]) => {
        calls.push(
          `${name} ${args.filter((a) => typeof a !== "object").join(" ")}`,
        );
      };
    vi.spyOn(api, "playerCommandUnGroup").mockImplementation(log("ungroup"));
    vi.spyOn(api, "playerCommandSetMembers").mockImplementation(
      async (lead, add, remove) => {
        calls.push(`members ${lead} +${add?.join(",")} -${remove?.join(",")}`);
      },
    );
    vi.spyOn(api, "playerCommandVolumeSet").mockImplementation(log("volume"));
    vi.spyOn(api, "playerCommandStop").mockImplementation(log("stop"));
    vi.spyOn(api, "playMedia").mockImplementation(
      async (media, option, opts) => {
        calls.push(
          `play ${opts?.queue_id} ${String(media)} ${option} ${opts?.shuffle}`,
        );
      },
    );
    vi.spyOn(api, "getPlayerConfigValue").mockResolvedValue(100);
    vi.spyOn(api, "getDSPConfig").mockResolvedValue({} as DSPConfig);
    vi.spyOn(api, "getDSPIRs").mockResolvedValue([]);
    putOn.mockImplementation(async (id: string) => {
      calls.push(`sound ${id}`);
    });
    activeEq.mockReturnValue({ kind: "flat" });
    isEvening.mockReturnValue(false);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    for (const id of ["kitchen", "office", "garden", "den"])
      delete api.players[id];
  });
  const opts = (canChangeSound = true) => ({
    rooms: { kitchen: room("v1") },
    canChangeSound,
    nameOf: (id: string) => id,
  });

  it("ungroups, groups, sets volume, sound, plays and stops others, in that order", async () => {
    api.players.office.synced_to = "garden";
    api.players.den.playback_state = PlaybackState.PLAYING;
    const s = scene({ together: true, stopOthers: true });
    const plan = planScene(s, api.players);
    expect(plan.ungroup).toEqual(["office"]);
    expect(plan.join).toEqual(["office"]);
    expect(plan.playOn).toEqual(["kitchen"]);
    expect(plan.stop).toEqual(["den"]);
    const run = await runScene(s, plan, opts());
    expect(calls).toEqual([
      "ungroup office",
      "members kitchen +office -",
      "volume kitchen 30",
      "sound kitchen",
      `play kitchen library://playlist/1 ${QueueOption.REPLACE} true`,
      "stop den",
    ]);
    expect(Object.values(run).every((r) => r.state === "done")).toBe(true);
  });

  it("plays a room that cannot join on its own, and leaves a follower that is right alone", async () => {
    api.players.office.synced_to = "kitchen";
    api.players.kitchen.group_members = ["kitchen", "office", "den"];
    const s = scene({
      together: true,
      rooms: [
        { playerId: "kitchen", volume: null, version: null },
        { playerId: "office", volume: null, version: null },
        { playerId: "garden", volume: null, version: null },
      ],
    });
    const plan = planScene(s, api.players);
    expect(plan.ungroup).toEqual([]);
    expect(plan.alone).toEqual(["garden"]);
    expect(plan.leave).toEqual(["den"]);
    const run = await runScene(s, plan, opts());
    expect(calls).toContain("members kitchen + -den");
    expect(calls.filter((c) => c.startsWith("play"))).toHaveLength(2);
    expect(run.garden.notes.map((n) => n.key)).toContain("note_alone");
  });

  it("leaves the sound alone in evening mode, when it already plays, or without the right", async () => {
    isEvening.mockReturnValue(true);
    let run = await runScene(scene(), planScene(scene(), api.players), opts());
    expect(putOn).not.toHaveBeenCalled();
    expect(run.kitchen.notes.map((n) => n.key)).toContain("note_evening");

    isEvening.mockReturnValue(false);
    activeEq.mockReturnValue({
      kind: "version",
      id: "v1",
      off: false,
    } as never);
    run = await runScene(scene(), planScene(scene(), api.players), opts());
    expect(putOn).not.toHaveBeenCalled();

    run = await runScene(scene(), planScene(scene(), api.players), opts(false));
    expect(run.kitchen.notes.map((n) => n.key)).toContain(
      "note_sound_not_allowed",
    );
    expect(putOn).not.toHaveBeenCalled();
  });

  it("carries on when one room fails, and says a room is gone", async () => {
    api.players.office.available = false;
    vi.mocked(api.playerCommandVolumeSet).mockRejectedValueOnce(
      new Error("nope"),
    );
    const s = scene({
      rooms: [
        { playerId: "kitchen", volume: 30, version: null },
        { playerId: "garden", volume: 20, version: null },
        { playerId: "office", volume: 20, version: null },
      ],
    });
    const run = await runScene(s, planScene(s, api.players), opts());
    expect(run.kitchen).toMatchObject({ state: "failed", error: "nope" });
    expect(run.garden.state).toBe("done");
    expect(run.office.state).toBe("failed");
    expect(run.office.notes[0].key).toBe("note_missing");
    expect(calls.some((c) => c.startsWith("play garden"))).toBe(true);
    expect(calls.some((c) => c.startsWith("play kitchen"))).toBe(false);
  });

  it("names the rooms where someone else listens, in the scene or to be stopped", () => {
    store.currentUser = user({ user_id: "me" });
    const listen = (id: string, userid: string) => {
      api.players[id].playback_state = PlaybackState.PLAYING;
      api.queues[id] = playerQueue({
        queue_id: id,
        active: true,
        current_item: { ...queueItem({ queue_id: id }), userid } as never,
      });
    };
    listen("kitchen", "other");
    listen("office", "me");
    listen("den", "third");
    const plan = planScene(scene({ stopOthers: true }), api.players);
    expect(takeovers(plan)).toEqual([
      { playerId: "kitchen", userId: "other" },
      { playerId: "den", userId: "third" },
    ]);
    for (const id of ["kitchen", "office", "den"]) delete api.queues[id];
    store.currentUser = undefined;
  });

  it("knows the room's limit under an evening limit", () => {
    expect(roomLimit(40, { before: 80, set: 40 })).toBe(80);
    expect(roomLimit(60, { before: 80, set: 40 })).toBe(60);
    expect(roomLimit(null, undefined)).toBe(100);
  });
});

describe("the Home Assistant script", () => {
  const s = scene({
    together: true,
    stopOthers: true,
    rooms: [
      { playerId: "kitchen", volume: 30, version: "v1" },
      { playerId: 'off"ice', volume: 10, version: "v2" },
      { playerId: "garden", volume: null, version: null },
    ],
  });
  const yaml = sceneScriptYaml({
    scene: s,
    plan: scriptPlan(s, (_lead, member) => member !== "garden"),
    presets: { [presetKey("kitchen", "v1")]: "preset-1" },
    nameOf: (id) => id.toUpperCase(),
    alias: "Scene: Morning",
  });

  it("uses only Music Assistant's ids, quoted, and nothing to fill in", () => {
    expect(yaml).not.toContain("CHANGE_ME");
    expect(yaml).toContain('player_id: "kitchen"');
    expect(yaml).toContain('player_id: "off\\"ice"');
    expect(yaml).toContain('player_ids_to_add: ["off\\"ice"]');
    expect(yaml).toContain('preset_id: "preset-1"');
    expect(yaml).toContain('media: "library://playlist/1"');
    expect(yaml).toContain("shuffle: true");
    expect(yaml).toContain("rest_command.music_assistant_command");
  });

  it("plays where it must, skips sounds without a preset and stops the others", () => {
    expect(yaml.match(/command: player_queues\/play_media/g)).toHaveLength(2);
    expect(yaml).toContain('queue_id: "garden"');
    expect(yaml.match(/apply_preset/g)).toHaveLength(1);
    expect(yaml.match(/players\/cmd\/ungroup/g)).toHaveLength(3);
    expect(yaml).toContain("command: players/all");
    expect(yaml).toContain('scene_rooms: ["kitchen", "off\\"ice", "garden"]');
    expect(yaml.indexOf("ungroup")).toBeLessThan(yaml.indexOf("set_members"));
    expect(yaml.indexOf("set_members")).toBeLessThan(
      yaml.indexOf("volume_set"),
    );
    expect(yaml.indexOf("apply_preset")).toBeLessThan(
      yaml.indexOf("play_media"),
    );
  });
});
