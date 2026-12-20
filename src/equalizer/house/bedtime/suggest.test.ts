// Story suggestions: search words by age, what is left out, what is remembered, the uri a
// playlist gets and the searches themselves. Claude AI, 2026-12-21.
import { api } from "@/plugins/api";
import { MediaType, type Track } from "@/plugins/api/interfaces";
import { afterEach, describe, expect, it, vi } from "vitest";
import { track } from "../../../../tests/fixtures/track";
import { emptySuggest, type Suggestion } from "./data";
import {
  afterSearch,
  dueForRefresh,
  isScary,
  knownKeys,
  language,
  looksLikeSong,
  pickSuggestions,
  playlistId,
  REFRESH_EVERY_MS,
  searchWords,
  trackKeys,
  uriForPlaylist,
  without,
} from "./suggest";
import { addToList, findSuggestions } from "./suggestApi";
import { SCARY_WORDS, SEARCH_WORDS } from "./suggestWords";

const found = (name: string, id: string, over: Partial<Track> = {}): Track =>
  track({
    item_id: id,
    provider: "svc--a",
    name,
    duration: 600,
    provider_mappings: [
      {
        item_id: id,
        provider_domain: "svc",
        provider_instance: "svc--a",
        available: true,
      } as Track["provider_mappings"][number],
    ],
    ...over,
  });

const suggestion = (key: string, name = key): Suggestion => ({
  key,
  uri: `svc--a://track/${key.split(":")[1] ?? key}`,
  name,
  by: "",
  seconds: 600,
  image: null,
});

describe("search words", () => {
  it("takes only the words for the age and nothing scary for the young", () => {
    const young = searchWords(7, 0);
    expect(young.length).toBeGreaterThan(5);
    expect(young.some((q) => isScary(q))).toBe(false);
    expect(searchWords(12, 0).some((q) => isScary(q))).toBe(true);
    expect(searchWords(4, 0)).toContain("godnathistorie for de mindste");
    expect(searchWords(7, 0)).not.toContain("godnathistorie for de mindste");
  });

  it("starts at the next words on the next turn and keeps them all", () => {
    const words = [{ q: "a" }, { q: "b" }, { q: "c" }, { q: "d" }, { q: "e" }];
    expect(searchWords(7, 0, words)).toEqual(["a", "b", "c", "d", "e"]);
    expect(searchWords(7, 1, words)).toEqual(["e", "a", "b", "c", "d"]);
  });

  it("has a scary word in every search word meant for 9 and up only", () => {
    for (const w of SEARCH_WORDS.filter((x) => (x.min ?? 0) >= 9))
      expect(SCARY_WORDS.some((s) => w.q.includes(s))).toBe(true);
  });
});

describe("judging a title", () => {
  it("tells Danish from other languages where it can", () => {
    expect(language("Godnathistorie: Den lille bjørn")).toBe("da");
    expect(language("The little bear - bedtime story for kids")).toBe("other");
    expect(language("Gute Nacht Geschichte für Kinder")).toBe("other");
    expect(language("Godnattsaga för barnen")).toBe("other");
    expect(language("Rasmus 3")).toBe("unknown");
  });

  it("finds songs as whole words and scary words inside words", () => {
    expect(looksLikeSong("Børnesange til natten")).toBe(true);
    expect(looksLikeSong("Sangfuglen og ræven")).toBe(false);
    expect(isScary("Spøgelseshistorie fra skoven")).toBe(true);
    expect(isScary("Ræven og haren")).toBe(false);
  });
});

describe("picking suggestions", () => {
  const age = 7;

  it("knows a track by its id on the service and by its name", () => {
    expect(trackKeys(found("Ræven", "x1"))).toEqual(["svc:x1", "name:ræven"]);
  });

  it("leaves out what is known, short, songs, scary and foreign, and repeats", () => {
    const list = [
      found("Eventyret om ræven", "1"),
      found("Eventyret om ræven", "1"),
      found("Kort historie", "2", { duration: 120 }),
      found("Uden længde", "3", { duration: 0 }),
      found("Godnat sang for børn", "4"),
      found("Heksen i skoven og børnene", "5"),
      found("The fox - a bedtime story", "6"),
      found("Historien om bjørnen", "7"),
      found("Kendt i forvejen", "8"),
      found("Samme navn", "9"),
    ];
    const known = new Set(["svc:8", "name:samme navn"]);
    const out = pickSuggestions(list, { age, known, max: 10 });
    expect(out.map((s) => s.key)).toEqual(["svc:1", "svc:7"]);
    expect(out[0]).toMatchObject({ seconds: 600, uri: "svc--a://track/1" });
  });

  it("lets the scary through from 9 and stops at the most asked for", () => {
    const list = [
      found("Heksen og børnene", "1"),
      found("Historien om ugle", "2"),
    ];
    expect(
      pickSuggestions(list, { age: 10, known: new Set(), max: 1 }),
    ).toHaveLength(1);
    expect(
      pickSuggestions(list, { age: 10, known: new Set(), max: 5 }).map(
        (s) => s.key,
      ),
    ).toEqual(["svc:1", "svc:2"]);
  });
});

describe("what is remembered", () => {
  it("counts the old list as shown after a search and takes the turn on", () => {
    const state = { ...emptySuggest(), list: [suggestion("svc:1", "Et")] };
    const next = afterSearch(state, [suggestion("svc:2")], 1000);
    expect(next).toMatchObject({ at: 1000, turn: 1 });
    expect(next.shown).toEqual(["svc:1", "name:et"]);
    expect(next.list.map((s) => s.key)).toEqual(["svc:2"]);
  });

  it("remembers a declined one and an added one apart", () => {
    const state = {
      ...emptySuggest(),
      list: [suggestion("svc:1", "A"), suggestion("svc:2", "B")],
    };
    const declined = without(state, "svc:1", true);
    expect(declined.declined).toEqual(["svc:1", "name:a"]);
    expect(declined.list).toHaveLength(1);
    const added = without(declined, "svc:2", false);
    expect(added.shown).toEqual(["svc:2", "name:b"]);
    expect(knownKeys(added, ["svc:9"])).toEqual(
      new Set(["svc:9", "svc:2", "name:b", "svc:1", "name:a"]),
    );
  });

  it("does not suggest again what is on the list now", () => {
    const state = { ...emptySuggest(), list: [suggestion("svc:1", "A")] };
    expect(knownKeys(state, [])).toEqual(new Set(["svc:1", "name:a"]));
  });

  it("leaves out more scary words for the young", () => {
    expect(isScary("Djævelen og bonden")).toBe(true);
    expect(isScary("De tre bukke bruse")).toBe(false);
  });

  it("searches by itself again after a week", () => {
    expect(dueForRefresh(0, Date.now())).toBe(true);
    expect(dueForRefresh(1000, 1000 + REFRESH_EVERY_MS - 1)).toBe(false);
    expect(dueForRefresh(1000, 1000 + REFRESH_EVERY_MS)).toBe(true);
  });
});

describe("the uri a playlist gets", () => {
  const s = suggestion("svc:abc");

  it("keeps the uri of an account the user sees, or when all are allowed", () => {
    expect(uriForPlaylist(s, [])).toBe("svc--a://track/abc");
    expect(uriForPlaylist(s, ["svc--a"])).toBe("svc--a://track/abc");
  });

  it("names the service instead when the account is someone else's", () => {
    expect(uriForPlaylist(s, ["builtin", "svc--b"])).toBe("svc://track/abc");
    expect(uriForPlaylist(s, ["builtin", "other--c"])).toBeNull();
  });

  it("reads a library playlist's id", () => {
    expect(playlistId("library://playlist/12")).toBe("12");
    expect(playlistId("svc--a://playlist/12")).toBeNull();
  });
});

describe("asking Music Assistant", () => {
  afterEach(() => vi.restoreAllMocks());

  it("searches for the user on their accounts until there are enough", async () => {
    let n = 0;
    const send = vi.spyOn(api, "sendCommand").mockImplementation(async () => ({
      tracks: [found(`Historien om dyr ${++n}`, `t${n}`)],
    }));
    const out = await findSuggestions({
      age: 7,
      turn: 0,
      known: new Set(),
      as: { user: "child", providers: ["svc--k"] },
    });
    expect(out.length).toBeGreaterThanOrEqual(5);
    expect(send).toHaveBeenCalledWith(
      "music/search",
      expect.objectContaining({
        media_types: [MediaType.TRACK],
        providers: ["svc--k"],
        user: "child",
      }),
      { suppressGlobalError: true },
    );
  });

  it("throws when not one search worked", async () => {
    vi.spyOn(api, "sendCommand").mockRejectedValue(new Error("down"));
    await expect(
      findSuggestions({
        age: 7,
        turn: 0,
        known: new Set(),
        as: { user: null },
      }),
    ).rejects.toThrow("down");
  });

  it("adds by the service's name when the user cannot see the account", async () => {
    const add = vi
      .spyOn(api, "addPlaylistTracks")
      .mockResolvedValue({} as never);
    expect(
      await addToList(suggestion("svc:abc"), "library://playlist/5", [
        "svc--b",
      ]),
    ).toBe(true);
    expect(add).toHaveBeenCalledWith("5", ["svc://track/abc"]);
    expect(
      await addToList(suggestion("svc:abc"), "library://playlist/5", ["x--y"]),
    ).toBe(false);
  });
});
