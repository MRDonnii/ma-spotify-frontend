import { resolveRowsConfig } from "@/helpers/rowsConfig";
import { describe, expect, it } from "vitest";
import {
  NEW_RELEASES_ROW_ID,
  spotifyOrder,
  spotifyOrderConfig,
  withSpotifyRows,
  YOUR_PLAYLISTS_ROW_ID,
} from "./homeRows";

const MIXED = "ytmusic--x://folder/ytmusic--x_mixed_for_you";
const FORGOTTEN = "ytmusic--x://folder/ytmusic--x_Forgotten favorites";
const RECENT = "library://folder/recently_played";
const ALBUMS = "library://folder/recently_added_albums";
const OTHER = "library://folder/random_albums";
const UPSTREAM = [
  "players",
  "top_picks",
  RECENT,
  FORGOTTEN,
  MIXED,
  OTHER,
  ALBUMS,
  "statistics",
  "genres",
];

describe("spotifyOrder", () => {
  it("puts the Spotify rows first and players, statistics, genres last", () => {
    expect(withSpotifyRows(UPSTREAM)).toEqual([
      NEW_RELEASES_ROW_ID,
      RECENT,
      MIXED,
      YOUR_PLAYLISTS_ROW_ID,
      ALBUMS,
      FORGOTTEN,
      "top_picks",
      OTHER,
      "players",
      "statistics",
      "genres",
    ]);
  });

  it("leaves unknown rows in their existing order", () => {
    expect(spotifyOrder(["b", "a", RECENT])).toEqual([RECENT, "b", "a"]);
  });
});

describe("a saved order without the new rows", () => {
  it("gets new releases at the top, not at the bottom", () => {
    const saved = { order: ["players", "top_picks", RECENT, OTHER, MIXED] };
    const { order } = resolveRowsConfig(saved, withSpotifyRows(UPSTREAM));
    expect(order[0]).toBe(NEW_RELEASES_ROW_ID);
    // your playlists lands after its default predecessor
    expect(order.indexOf(YOUR_PLAYLISTS_ROW_ID)).toBe(order.indexOf(MIXED) + 1);
  });
});

describe("spotifyOrderConfig", () => {
  it("writes Spotify's order and switches its rows on", () => {
    const available = withSpotifyRows(UPSTREAM);
    const cfg = spotifyOrderConfig(
      {
        hidden: [NEW_RELEASES_ROW_ID, ALBUMS, "players"],
        shown: [],
        order: ["gone://folder/x", ...UPSTREAM],
      },
      available,
    );
    expect(cfg.order).toEqual([...available, "gone://folder/x"]);
    expect(cfg.hidden).toEqual(["players"]);
    expect(cfg.shown).toContain(NEW_RELEASES_ROW_ID);
    expect(cfg.shown).toContain(ALBUMS);
    expect(cfg.shown).not.toContain("players");
  });
});
