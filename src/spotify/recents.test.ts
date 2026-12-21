import { beforeEach, describe, expect, it, vi } from "vitest";

const { apiMock } = vi.hoisted(() => ({
  apiMock: { sendCommand: vi.fn(), getRecentlyPlayedItems: vi.fn() },
}));

vi.mock("@/plugins/api", () => ({ api: apiMock, default: apiMock }));

import { type ItemMapping, MediaType } from "@/plugins/api/interfaces";
import {
  RECENT_CONTEXT_TYPES,
  RECENT_TYPES,
  fetchRecents,
  isMissingFilter,
  mergeRecents,
  resetRecentsSupport,
} from "./recents";

const item = (media_type: string, id: string): ItemMapping =>
  ({
    item_id: id,
    provider: "library",
    media_type,
    name: `${media_type} ${id}`,
    uri: `library://${media_type}/${id}`,
    available: true,
  }) as unknown as ItemMapping;

describe("mergeRecents", () => {
  it("keeps the order, drops duplicates and stops at the limit", () => {
    const a = item("playlist", "1");
    const b = item("album", "2");
    const c = item("track", "3");
    expect(mergeRecents([[a, b, a, c]], 2)).toEqual([a, b]);
    expect(mergeRecents([[a, b, a, c]], 8)).toEqual([a, b, c]);
  });

  it("puts earlier lists first and fills up with later ones", () => {
    const pl = item("playlist", "1");
    const al = item("album", "1");
    const t1 = item("track", "1");
    const t2 = item("track", "2");
    expect(
      mergeRecents(
        [
          [pl, al],
          [t1, t2, t1],
        ],
        3,
      ),
    ).toEqual([pl, al, t1]);
  });

  it("tells the same id of different types apart", () => {
    const tr = item("track", "5");
    const al = item("album", "5");
    expect(mergeRecents([[tr, al]], 8)).toHaveLength(2);
  });
});

describe("fetchRecents", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetRecentsSupport();
  });

  it("asks once for what the user started", async () => {
    const pl = item("playlist", "1");
    apiMock.sendCommand.mockResolvedValue([pl, pl]);
    expect(await fetchRecents(8)).toEqual([pl]);
    expect(apiMock.sendCommand).toHaveBeenCalledTimes(1);
    const [command, args, options] = apiMock.sendCommand.mock.calls[0];
    expect(command).toBe("music/recently_played_items");
    expect(args).toMatchObject({
      limit: 8,
      media_types: RECENT_TYPES,
      user_initiated_only: true,
      fully_played_only: false,
    });
    expect(options).toEqual({ suppressGlobalError: true });
    expect(apiMock.getRecentlyPlayedItems).not.toHaveBeenCalled();
  });

  it("on a server without the filter: contexts first, then tracks, and remembers it", async () => {
    apiMock.sendCommand.mockRejectedValue(
      new Error("Invalid parameter: 'user_initiated_only'"),
    );
    const pl = item("playlist", "1");
    const t1 = item("track", "1");
    apiMock.getRecentlyPlayedItems.mockImplementation(
      async (_limit: number, types: MediaType[]) =>
        types.includes(MediaType.TRACK) ? [t1] : [pl],
    );
    expect(await fetchRecents(8)).toEqual([pl, t1]);
    expect(apiMock.getRecentlyPlayedItems).toHaveBeenCalledWith(
      8,
      RECENT_CONTEXT_TYPES,
    );
    await fetchRecents(8);
    expect(apiMock.sendCommand).toHaveBeenCalledTimes(1);
  });

  it("passes other errors on", async () => {
    apiMock.sendCommand.mockRejectedValue(new Error("connection lost"));
    await expect(fetchRecents(8)).rejects.toThrow("connection lost");
    expect(apiMock.getRecentlyPlayedItems).not.toHaveBeenCalled();
  });

  it("recognises the missing filter error only", () => {
    expect(isMissingFilter(new Error("Invalid parameter: 'x'"))).toBe(true);
    expect(isMissingFilter(new Error("boom"))).toBe(false);
    expect(isMissingFilter("Invalid parameter")).toBe(false);
  });
});
