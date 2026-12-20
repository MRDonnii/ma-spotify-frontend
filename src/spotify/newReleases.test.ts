import type { Album, Artist } from "@/plugins/api/interfaces";
import { describe, expect, it } from "vitest";
import {
  catalogSource,
  matchArtistByName,
  mapLimited,
  rankArtists,
  releaseTimestamp,
  selectNewReleases,
} from "./newReleases";

const NOW = Date.UTC(2026, 10, 21);
const DAY = 86_400_000;

const album = (
  uri: string,
  name: string,
  artist: string,
  extra: Partial<Album> & { date?: string } = {},
): Album =>
  ({
    uri,
    name,
    artists: [{ name: artist }],
    year: extra.year ?? null,
    album_type: extra.album_type ?? "album",
    metadata: { release_date: extra.date ?? null },
  }) as unknown as Album;

describe("releaseTimestamp", () => {
  it("uses the release date, else the middle of the year", () => {
    expect(releaseTimestamp(album("a", "A", "X", { date: "2026-03-04" }))).toBe(
      Date.UTC(2026, 2, 4),
    );
    expect(releaseTimestamp(album("a", "A", "X", { year: 2026 }))).toBe(
      Date.UTC(2026, 6, 1),
    );
    expect(releaseTimestamp(album("a", "A", "X"))).toBeUndefined();
  });
});

describe("selectNewReleases", () => {
  it("keeps the last year, newest first", () => {
    const result = selectNewReleases(
      [
        album("old", "Old", "X", { date: "2024-01-01" }),
        album("mid", "Mid", "X", { date: "2026-05-01" }),
        album("new", "New", "Y", { date: "2026-11-10" }),
        album("undated", "Undated", "Y"),
        album("future", "Future", "Y", { date: "2027-02-01" }),
      ],
      NOW,
      10,
    );
    expect(result.map((a) => a.uri)).toEqual(["new", "mid"]);
  });

  it("counts a release once across sources and editions", () => {
    const result = selectNewReleases(
      [
        album("spotify://1", "Glød", "Lumen", { date: "2026-10-01" }),
        album("ytmusic://1", "Glød", "Lumen", { date: "2026-10-01" }),
        album("spotify://2", "Glød (Deluxe Edition)", "Lumen", {
          date: "2026-09-01",
        }),
        album("spotify://3", "Glød", "Another artist", { date: "2026-08-01" }),
        album("spotify://1", "Glød", "Lumen", { date: "2026-10-01" }),
      ],
      NOW,
      10,
    );
    expect(result.map((a) => a.uri)).toEqual(["spotify://1", "spotify://3"]);
  });

  it("stops at the limit", () => {
    const many = Array.from({ length: 30 }, (_, i) =>
      album(`u${i}`, `N${i}`, `Artist ${i}`, {
        date: new Date(NOW - i * DAY).toISOString(),
      }),
    );
    expect(selectNewReleases(many, NOW, 20)).toHaveLength(20);
  });
});

describe("selectNewReleases per artist", () => {
  it("gives one artist at most three releases", () => {
    const busy = Array.from({ length: 6 }, (_, i) =>
      album(`b${i}`, `Single ${i}`, "Busy", {
        date: new Date(NOW - i * DAY).toISOString(),
      }),
    );
    const other = album("o", "Other", "Quiet", { date: "2026-06-01" });
    const result = selectNewReleases([...busy, other], NOW, 20);
    expect(result.map((a) => a.uri)).toEqual(["b0", "b1", "b2", "o"]);
  });
});

describe("rankArtists", () => {
  it("interleaves the sources, once each, up to the limit", () => {
    const a = (id: string) => ({ item_id: id, provider: "library" });
    const ranked = rankArtists(
      [[a("1"), a("2"), a("3")], [a("2"), a("4")], [a("5")]],
      4,
    );
    expect(ranked.map((x) => x.item_id)).toEqual(["1", "2", "5", "4"]);
  });
});

describe("catalogSource", () => {
  it("prefers a streaming catalog the artist is mapped to", () => {
    const artist = {
      item_id: "7",
      provider: "library",
      provider_mappings: [
        { item_id: "/music/x", provider_instance: "files", available: true },
        { item_id: "sp-7", provider_instance: "spotify--1", available: true },
      ],
    } as unknown as Artist;
    expect(catalogSource(artist, (id) => id.startsWith("spotify"))).toEqual({
      itemId: "sp-7",
      provider: "spotify--1",
    });
    // no fallback to the library item: the server would ask every provider
    // the artist is mapped to, Spotify included
    expect(catalogSource(artist, () => false)).toBeUndefined();
  });
});

describe("matchArtistByName", () => {
  const c = (name: string) => ({ name });
  it("matches loosely on case, accents, 'the' and punctuation", () => {
    expect(matchArtistByName("Bjôrk", [c("Muse"), c("Bjork")])).toEqual(
      c("Bjork"),
    );
    expect(
      matchArtistByName("The Tony Rich Project", [c("Tony Rich Project")]),
    ).toBeDefined();
    expect(matchArtistByName("L.O.C.", [c("LOC")])).toEqual(c("LOC"));
    expect(
      matchArtistByName("Dead by April", [c("DEAD BY APRIL")]),
    ).toBeDefined();
  });
  it("does not take a different artist", () => {
    expect(
      matchArtistByName("Annika", [c("Anika"), c("Annika Aakjær")]),
    ).toBeUndefined();
    expect(matchArtistByName("", [c("")])).toBeUndefined();
  });
});

describe("mapLimited", () => {
  it("never runs more than the limit at once and keeps the order", async () => {
    let running = 0;
    let peak = 0;
    const result = await mapLimited([1, 2, 3, 4, 5, 6, 7], 3, async (n) => {
      running++;
      peak = Math.max(peak, running);
      await new Promise((resolve) => setTimeout(resolve, 1));
      running--;
      return n * 2;
    });
    expect(peak).toBeLessThanOrEqual(3);
    expect(result).toEqual([2, 4, 6, 8, 10, 12, 14]);
  });
});
