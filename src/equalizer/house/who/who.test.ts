// "Who plays where": the rooms and their members, and the warning before taking over a room
// someone else listens in. Claude AI, 2026-12-20.
import { api } from "@/plugins/api";
import { PlaybackState, PlayerType } from "@/plugins/api/interfaces";
import { store } from "@/plugins/store";
import { flushPromises } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { nextTick } from "vue";
import { toast } from "vue-sonner";
import { player } from "../../../../tests/fixtures/player";
import { playerQueue } from "../../../../tests/fixtures/playerQueue";
import { queueItem } from "../../../../tests/fixtures/queueItem";
import { user } from "../../../../tests/fixtures/user";
import { startedBy } from "./nowPlaying";
import { whoRooms } from "./rooms";
import { resetTakeOver, watchTakeOver } from "./takeover";

vi.mock("vue-sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}));

describe("rooms", () => {
  it("puts playing rooms first and members under their leader", () => {
    const players = {
      a: player({ player_id: "a", name: "Attic" }),
      b: player({
        player_id: "b",
        name: "Bath",
        playback_state: PlaybackState.PLAYING,
        group_members: ["b", "c"],
      }),
      c: player({ player_id: "c", name: "Cellar", synced_to: "b" }),
      d: player({ player_id: "d", name: "Den", available: false }),
      e: player({ player_id: "e", name: "Extra", hide_in_ui: true }),
      g: player({ player_id: "g", name: "Group", type: PlayerType.GROUP }),
    };
    const rooms = whoRooms(players);
    expect(rooms.map((r) => [r.player.player_id, r.state])).toEqual([
      ["b", "playing"],
      ["a", "idle"],
      ["d", "unavailable"],
    ]);
    expect(rooms[0].members.map((m) => m.player_id)).toEqual(["c"]);
  });
});

const ME = "me-id";
const OTHER = "other-id";

function playing(id: string, userid: string | null) {
  api.players[id] = player({
    player_id: id,
    name: `Room ${id}`,
    playback_state: PlaybackState.PLAYING,
    active_source: id,
  });
  api.queues[id] = playerQueue({
    queue_id: id,
    current_item: { ...queueItem(), userid } as never,
  });
}

describe("taking over a room", () => {
  let stop: () => void;
  beforeEach(() => {
    store.currentUser = user({ user_id: ME });
    vi.spyOn(api, "getShareCandidates").mockResolvedValue([
      { user_id: OTHER, username: "alex", display_name: "Alex" },
    ] as never);
    playing("x", OTHER);
    playing("y", ME);
    playing("z", null);
    store.activePlayerId = undefined;
    resetTakeOver();
    stop = watchTakeOver();
  });
  afterEach(() => {
    stop();
    for (const id of ["x", "y", "z"]) {
      delete api.players[id];
      delete api.queues[id];
    }
    store.activePlayerId = undefined;
    store.currentUser = undefined;
    vi.restoreAllMocks();
    vi.mocked(toast.warning).mockClear();
  });

  const pick = async (id: string) => {
    store.activePlayerId = id;
    await nextTick();
    await flushPromises();
  };

  it("warns once when someone else listens there", async () => {
    expect(startedBy(api.players.x)).toBe(OTHER);
    await pick("y");
    await pick("x");
    expect(toast.warning).toHaveBeenCalledOnce();
    expect(vi.mocked(toast.warning).mock.calls[0][0]).toContain("Alex");
    expect(vi.mocked(toast.warning).mock.calls[0][0]).toContain("Room x");
    await pick("y");
    await pick("x");
    expect(toast.warning).toHaveBeenCalledOnce();
  });

  it("does not warn for the speaker the app opens with", async () => {
    await pick("x");
    expect(toast.warning).not.toHaveBeenCalled();
  });

  it("does not warn for your own music or music nobody is noted for", async () => {
    await pick("y");
    await pick("z");
    expect(toast.warning).not.toHaveBeenCalled();
  });

  it("does not warn when the music is paused", async () => {
    api.players.x.playback_state = PlaybackState.PAUSED;
    await pick("y");
    await pick("x");
    expect(toast.warning).not.toHaveBeenCalled();
  });
});
