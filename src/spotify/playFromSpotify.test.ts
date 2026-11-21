import type { Album } from "@/plugins/api/interfaces";
import { beforeEach, describe, expect, it, vi } from "vitest";

const search = vi.fn();
vi.mock("@/plugins/api", () => ({
  api: {
    search: (...args: unknown[]) => search(...args),
    providers: {
      "spotify--a": {
        domain: "spotify",
        available: true,
        instance_id: "spotify--a",
      },
      "spotify--b": {
        domain: "spotify",
        available: true,
        instance_id: "spotify--b",
      },
    },
    playMediaResolver: undefined,
  },
}));
vi.mock("@/plugins/store", () => ({
  store: { currentUser: { provider_filter: ["spotify--b", "ytmusic--x"] } },
}));

const { albumNameKey, matchAlbum, spotifyInstance, spotifyVersion } =
  await import("./playFromSpotify");

const album = (uri: string, name: string, artist: string): Album =>
  ({
    uri,
    name,
    artists: [{ name: artist }],
    media_type: "album",
  }) as unknown as Album;

describe("new releases from Spotify", () => {
  beforeEach(() => search.mockReset());

  it("matches the title loosely and needs an artist in common", () => {
    expect(albumNameKey("Glød (Deluxe Edition) - EP")).toBe(
      albumNameKey("glød"),
    );
    const yt = album("ytmusic://album/1", "Juneau", "FLOYA");
    expect(
      matchAlbum(yt, [
        album("spotify://album/x", "Juneau", "Other"),
        album("spotify://album/y", "Juneau - Single", "Floya"),
      ])?.uri,
    ).toBe("spotify://album/y");
    expect(
      matchAlbum(yt, [album("spotify://album/x", "Juno", "FLOYA")]),
    ).toBeUndefined();
  });

  it("uses the user's own Spotify and searches once per play", async () => {
    expect(spotifyInstance()).toBe("spotify--b");
    const yt = album("ytmusic://album/1", "Desperado", "Annika");
    search.mockResolvedValue({
      albums: [album("spotify://album/z", "Desperado", "Annika")],
    });
    expect((await spotifyVersion(yt)).uri).toBe("spotify://album/z");
    expect(search).toHaveBeenCalledTimes(1);
    expect(search).toHaveBeenCalledWith("Desperado Annika", ["album"], 5, [
      "spotify--b",
    ]);
  });

  it("plays the YouTube Music album when Spotify has no match or fails", async () => {
    const yt = album("ytmusic://album/1", "Desperado", "Annika");
    search.mockResolvedValueOnce({ albums: [] });
    expect((await spotifyVersion(yt)).uri).toBe(yt.uri);
    search.mockRejectedValueOnce(new Error("rate limited"));
    expect((await spotifyVersion(yt)).uri).toBe(yt.uri);
    expect(search).toHaveBeenCalledTimes(2);
  });
});
