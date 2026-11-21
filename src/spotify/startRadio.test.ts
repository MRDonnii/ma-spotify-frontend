import { beforeEach, describe, expect, it, vi } from "vitest";

const { apiMock, storeMock, toastMock, supported } = vi.hoisted(() => ({
  apiMock: { getPlaylist: vi.fn(), playMedia: vi.fn() },
  storeMock: { activePlayer: { player_id: "p1" } as unknown },
  toastMock: { success: vi.fn(), error: vi.fn() },
  supported: { value: true },
}));

vi.mock("@/plugins/api", () => ({ default: apiMock }));
vi.mock("@/plugins/store", () => ({ store: storeMock }));
vi.mock("@/plugins/i18n", () => ({
  $t: (key: string, args?: unknown[]) => `${key}:${(args ?? []).join(",")}`,
}));
vi.mock("@/helpers/radio", () => ({ radioSupported: () => supported.value }));
vi.mock("vue-sonner", () => ({ toast: toastMock }));

import { QueueOption } from "@/plugins/api/interfaces";
import type { MediaItemTypeOrItemMapping } from "@/plugins/api/interfaces";
import { startRadio, startRadioMenuItem } from "./startRadio";

const track = {
  uri: "library://track/7",
  name: "Fire Away",
  media_type: "track",
} as unknown as MediaItemTypeOrItemMapping;

describe("startRadio (Spotify layout)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    supported.value = true;
    storeMock.activePlayer = { player_id: "p1" };
  });

  it("plays the item's radio playlist at once, replacing the queue", async () => {
    const radio = { uri: "radio_playlist://playlist/library://track/7" };
    apiMock.getPlaylist.mockResolvedValue(radio);
    apiMock.playMedia.mockResolvedValue(undefined);
    await startRadio(track);
    expect(apiMock.getPlaylist).toHaveBeenCalledWith(
      "library://track/7",
      "radio_playlist",
    );
    expect(apiMock.playMedia).toHaveBeenCalledWith(radio, QueueOption.REPLACE, {
      suppressGlobalError: true,
    });
    expect(toastMock.success).toHaveBeenCalledWith(
      "spotify.radio_started:Fire Away",
    );
  });

  it("tells the user when the radio cannot start", async () => {
    apiMock.getPlaylist.mockRejectedValue(new Error("nope"));
    await startRadio(track);
    expect(apiMock.playMedia).not.toHaveBeenCalled();
    expect(toastMock.error).toHaveBeenCalledWith(
      "spotify.radio_failed:Fire Away",
    );
  });

  it("offers the menu entry only for items that can seed a radio", () => {
    expect(startRadioMenuItem(track)).toHaveLength(1);
    expect(startRadioMenuItem(track)[0].label).toBe("spotify.start_radio");
    supported.value = false;
    expect(startRadioMenuItem(track)).toEqual([]);
  });

  it("is disabled without an active speaker", () => {
    storeMock.activePlayer = null;
    expect(startRadioMenuItem(track)[0].disabled).toBe(true);
  });
});
