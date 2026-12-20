// Moving the music: which rooms it can come from and go to, the saved form and the automation.
// Claude AI, 2026-12-20.
import { api } from "@/plugins/api";
import { PlaybackState } from "@/plugins/api/interfaces";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { player } from "../../../../tests/fixtures/player";
import { playerQueue } from "../../../../tests/fixtures/playerQueue";
import { queueItem } from "../../../../tests/fixtures/queueItem";
import { DEFAULT_MOVE, moveAutomationYaml, readMove } from "./settings";
import { movable, moveSources, moveTargets } from "./sources";

const IDS = ["kitchen", "office", "garden", "den", "hidden"];
const playing = (id: string, item = true) => {
  api.players[id].playback_state = PlaybackState.PLAYING;
  api.queues[id] = playerQueue({
    queue_id: id,
    active: true,
    current_item: item ? queueItem({ queue_id: id, name: `${id} song` }) : null,
  });
};

describe("where the music can come from", () => {
  beforeEach(() => {
    for (const id of IDS) api.players[id] = player({ player_id: id, name: id });
  });
  afterEach(() => {
    for (const id of IDS) {
      delete api.players[id];
      delete api.queues[id];
    }
  });

  it("offers each room that plays, once, but never the room itself", () => {
    playing("office");
    playing("garden");
    playing("kitchen");
    const found = moveSources(api.players.kitchen, api.players);
    expect(found.map((s) => s.player.player_id)).toEqual(["garden", "office"]);
  });

  it("leaves out followers, paused or empty rooms, hidden rooms and groups the room is in", () => {
    playing("office");
    playing("den", false);
    playing("hidden");
    api.players.hidden.hide_in_ui = true;
    playing("garden");
    api.players.garden.synced_to = "office";
    expect(
      moveSources(api.players.kitchen, api.players).map(
        (s) => s.player.player_id,
      ),
    ).toEqual(["office"]);
    // a room that follows the one that plays cannot take its music
    api.players.kitchen.synced_to = "office";
    expect(moveSources(api.players.kitchen, api.players)).toEqual([]);
  });

  it("moves the leader's queue when the player follows one, to rooms that can take it", () => {
    playing("office");
    api.players.garden.synced_to = "office";
    const from = movable(api.players.garden, api.players);
    expect(from?.player.player_id).toBe("office");
    const targets = moveTargets(from!, api.players).map((p) => p.player_id);
    expect(targets).toContain("kitchen");
    expect(targets).not.toContain("office");
    expect(targets).not.toContain("garden");
    api.players.den.available = false;
    expect(
      moveTargets(from!, api.players).map((p) => p.player_id),
    ).not.toContain("den");
    expect(movable(api.players.kitchen, api.players)).toBeNull();
  });
});

describe("moving by motion", () => {
  it("reads the saved form safely and keeps unknown fields", () => {
    expect(readMove(undefined)).toEqual(DEFAULT_MOVE);
    expect(
      readMove({
        v: 1,
        emptyMinutes: 500,
        quietFrom: "25:00",
        gapMinutes: 3.4,
        x: 1,
      }),
    ).toEqual({ ...DEFAULT_MOVE, emptyMinutes: 60, gapMinutes: 3, x: 1 });
  });

  it("makes an automation from the blueprint with everything to pick marked", () => {
    const yaml = moveAutomationYaml(
      { ...DEFAULT_MOVE, emptyMinutes: 7, quietFrom: "23:30" },
      'Move "here"',
    );
    expect(yaml).toContain('alias: "Move \\"here\\""');
    expect(yaml).toContain("path: music_assistant/move-music-here.yaml");
    expect(yaml).toContain("empty_minutes: 7");
    expect(yaml).toContain('quiet_from: "23:30:00"');
    expect(yaml).toContain('quiet_to: "07:00:00"');
    expect(yaml.match(/CHANGE_ME/g)).toHaveLength(5);
  });
});

describe("moving the music", () => {
  it("says so when the server refuses, and does not call it moved", async () => {
    const { vi } = await import("vitest");
    const { toast } = await import("vue-sonner");
    const { useMove } = await import("./useMove");
    const { store } = await import("@/plugins/store");
    for (const id of ["a", "b"]) api.players[id] = player({ player_id: id });
    const queue = playerQueue({ queue_id: "a", current_item: queueItem({}) });
    const send = vi
      .spyOn(api, "sendCommand")
      .mockRejectedValueOnce(new Error("no way"));
    const error = vi.spyOn(toast, "error").mockImplementation(() => "");
    const success = vi.spyOn(toast, "success").mockImplementation(() => "");
    store.activePlayerId = "a";
    const moved = await useMove().move(
      { player: api.players.a, queue },
      api.players.b,
    );
    expect(moved).toBe(false);
    expect(send).toHaveBeenCalledWith("player_queues/transfer", {
      source_queue_id: "a",
      target_queue_id: "b",
    });
    expect(error).toHaveBeenCalled();
    expect(success).not.toHaveBeenCalled();
    expect(store.activePlayerId).toBe("a");
    vi.restoreAllMocks();
    delete api.players.a;
    delete api.players.b;
  });
});
