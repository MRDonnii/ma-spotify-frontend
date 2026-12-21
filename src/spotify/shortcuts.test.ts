import { beforeEach, describe, expect, it, vi } from "vitest";

const { apiMock } = vi.hoisted(() => ({
  apiMock: {
    sendCommand: vi.fn(),
    getRecentlyPlayedItems: vi.fn(),
    getLibraryPlaylists: vi.fn(),
  },
}));

vi.mock("@/plugins/api", () => ({ api: apiMock, default: apiMock }));

import type { ItemMapping } from "@/plugins/api/interfaces";
import { resetRecentsSupport } from "./recents";
import {
  fetchShortcuts,
  fillShortcuts,
  isPlayingFrom,
  rankShortcuts,
} from "./shortcuts";

const item = (
  media_type: string,
  name: string,
  provider = "library",
  available = true,
): ItemMapping =>
  ({
    item_id: name,
    provider,
    media_type,
    name,
    uri: `${provider}://${media_type}/${name}`,
    available,
  }) as unknown as ItemMapping;

const names = (items: { name: string }[]) => items.map((i) => i.name);
const times = (count: number, value: ItemMapping) =>
  Array.from({ length: count }, () => value);

describe("rankShortcuts", () => {
  it("puts what is started often before what was started once", () => {
    const history = [
      item("album", "new"),
      ...times(5, item("playlist", "habit")),
      item("artist", "once"),
    ];
    expect(names(rankShortcuts(history, 8))).toEqual(["habit", "new", "once"]);
  });

  it("lets an old habit fade", () => {
    const history = [
      ...times(4, item("playlist", "now")),
      ...Array.from({ length: 120 }, (_, i) => item("album", `a${i}`)),
      ...times(10, item("playlist", "then")),
    ];
    expect(names(rankShortcuts(history, 8))[0]).toBe("now");
    expect(names(rankShortcuts(history, 8))).not.toContain("then");
  });

  it("keeps the last three started, even among strong habits", () => {
    const habits = Array.from({ length: 10 }, (_, i) =>
      times(3, item("playlist", `h${i}`)),
    ).flat();
    const newest = ["x", "y", "z"].map((n) => item("album", n));
    const result = names(rankShortcuts([...newest, ...habits], 8));
    expect(result).toHaveLength(8);
    expect(result).toEqual(expect.arrayContaining(["x", "y", "z"]));
  });

  it("leaves out tracks and what is gone, and merges the same name", () => {
    const history = [
      item("track", "song"),
      item("playlist", "Mix", "ytmusic--a"),
      item("playlist", "mix ", "ytmusic--b"),
      item("artist", "Mix"),
      item("album", "gone", "spotify--old", false),
    ];
    const result = rankShortcuts(history, 8);
    expect(result.map((i) => i.uri)).toEqual([
      "ytmusic--a://playlist/Mix",
      "library://artist/Mix",
    ]);
  });

  it("treats every source alike", () => {
    const history = [
      item("playlist", "yt", "ytmusic--a"),
      item("album", "local", "filesystem_local--a"),
      item("artist", "sp", "spotify--a"),
    ];
    expect(names(rankShortcuts(history, 8))).toEqual(["yt", "local", "sp"]);
  });
});

describe("fetchShortcuts", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    resetRecentsSupport();
  });

  it("asks once when the history fills the tiles", async () => {
    apiMock.sendCommand.mockResolvedValue([
      item("playlist", "a"),
      item("album", "b"),
    ]);
    expect(names(await fetchShortcuts(2))).toEqual(["a", "b"]);
    expect(apiMock.sendCommand).toHaveBeenCalledTimes(1);
    expect(apiMock.sendCommand.mock.calls[0][0]).toBe(
      "statistics/play_history",
    );
  });

  it("fills up from the recents, then the playlists, without tracks", async () => {
    apiMock.sendCommand.mockImplementation(async (command: string) =>
      command === "statistics/play_history"
        ? [item("playlist", "a")]
        : [item("track", "t"), item("playlist", "a"), item("album", "b")],
    );
    apiMock.getLibraryPlaylists.mockResolvedValue([
      item("playlist", "a"),
      item("playlist", "c"),
      item("playlist", "d"),
    ]);
    expect(names(await fetchShortcuts(3))).toEqual(["a", "b", "c"]);
  });

  it("works without a play history, and fails when nothing answers", async () => {
    apiMock.sendCommand.mockImplementation(async (command: string) => {
      if (command === "statistics/play_history") throw new Error("unknown");
      return [item("album", "b")];
    });
    expect(names(await fetchShortcuts(1))).toEqual(["b"]);
    apiMock.sendCommand.mockRejectedValue(new Error("offline"));
    await expect(fetchShortcuts(1)).rejects.toThrow("offline");
  });
});

describe("fillShortcuts and isPlayingFrom", () => {
  it("does not go past the limit", () => {
    const list = ["a", "b", "c"].map((n) => item("album", n));
    expect(names(fillShortcuts([list[0]], list, 2))).toEqual(["a", "b"]);
  });

  it("knows the playing item by id or by type and name", () => {
    const tile = item("playlist", "Mix");
    expect(isPlayingFrom([item("playlist", "Mix", "ytmusic--a")], tile)).toBe(
      true,
    );
    expect(isPlayingFrom([item("artist", "Mix")], tile)).toBe(false);
    expect(isPlayingFrom(undefined, tile)).toBe(false);
  });
});
