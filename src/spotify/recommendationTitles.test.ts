import { describe, expect, it } from "vitest";
import {
  localizeRecommendationFolder,
  recommendationRowKey,
} from "./recommendationTitles";

const DA: Record<string, string> = {
  "spotify.rec.favorite_radio_stations": "Foretrukne radiostationer",
  "spotify.rec.most_played_tracks": "Mest spillede numre",
  "spotify.rec.most_played_tracks_subtitle": "Dine favoritter gennem tiden",
};
const translate = (key: string) => DA[key];

describe("recommendationRowKey", () => {
  it("prefers the translation key and falls back to the English name", () => {
    expect(
      recommendationRowKey({ name: "x", translation_key: "recent_tracks" }),
    ).toBe("recent_tracks");
    expect(recommendationRowKey({ name: "favorite radio Stations " })).toBe(
      "favorite_radio_stations",
    );
    expect(recommendationRowKey({ name: "Spotify Mixes" })).toBeUndefined();
  });
});

describe("localizeRecommendationFolder", () => {
  it("translates a known English row and its subtitle", () => {
    const folder = localizeRecommendationFolder(
      { name: "Most Played Tracks", subtitle: "Your all-time favorites" },
      translate,
    );
    expect(folder.name).toBe("Mest spillede numre");
    expect(folder.subtitle).toBe("Dine favoritter gennem tiden");
  });

  it("leaves already localized and unknown rows alone", () => {
    const localized = { name: "Lavet til dig", subtitle: null };
    expect(localizeRecommendationFolder(localized, translate)).toBe(localized);
    const named = {
      name: "Meine Radios",
      subtitle: null,
      translation_key: "favorite_radio_stations",
    };
    expect(localizeRecommendationFolder(named, translate)).toBe(named);
  });

  it("keeps the English text when the locale has no translation", () => {
    const folder = { name: "Random albums", subtitle: null };
    expect(localizeRecommendationFolder(folder, translate)).toBe(folder);
  });
});
