// Bedtime: something new each night, "Get started" and whether a choice can play for the user it
// plays as. Claude AI, 2026-12-21.
import { MediaType } from "@/plugins/api/interfaces";
import { describe, expect, it } from "vitest";
import { canPlayFor, domainFromId, type AccessRules } from "./access";
import { MAX_STARTED, type Started } from "./data";
import {
  episodeCandidates,
  pickNew,
  recentStarts,
  storyOf,
  storyStarts,
  withStart,
  wrapAround,
} from "./nightly";
import { partsOf } from "./nightlyApi";
import {
  bedtimeScore,
  childRooms,
  propose,
  setupFrom,
  type Candidate,
} from "./start";

const night = (day: number) => `2026-01-${String(day).padStart(2, "0")}`;
const first = () => 0;

describe("something new each night", () => {
  it("knows the parts of one story by their titles", () => {
    expect(storyOf("The fox, part 2")).toBe("the fox");
    expect(storyOf("Ræven - del 1")).toBe("ræven");
    expect(storyOf("Fødel 3")).toBeNull();
    expect(storyOf("Hul igennem - Del 2 af 4")).toBe("hul igennem");
    expect(storyOf("Kapitel 3: Skoven")).toBe("skoven");
    expect(storyOf("The boat (2/3)")).toBe("the boat");
    expect(storyOf("The boat")).toBeNull();
    expect(storyOf("Delfinen")).toBeNull();
  });

  it("starts a story only at its first part", () => {
    const items = [
      { key: "a", name: "The fox" },
      { key: "b1", name: "The boat, part 1" },
      { key: "b2", name: "The boat, part 2" },
      { key: "c", name: "The owl" },
      { key: "d2", name: "The hill part 2" },
    ];
    expect(storyStarts(items)).toEqual(["a", "b1", "c", "d2"]);
  });

  it("knows what was started in the last two weeks, the latest first", () => {
    const started: Started[] = [
      { night: night(1), item: "old" },
      { night: night(10), item: "a" },
      { night: night(12), item: "b" },
      { night: night(13), item: "a" },
    ];
    expect(recentStarts(started, night(14))).toEqual(["a", "b", "old"]);
    expect(recentStarts(started, night(15))).toEqual(["a", "b"]);
  });

  it("picks one not started lately, and the same again the same night", () => {
    const started: Started[] = [
      { night: night(10), item: "a" },
      { night: night(11), item: "b" },
    ];
    expect(pickNew(["a", "b", "c", "d"], started, night(12), first)).toBe("c");
    expect(pickNew(["a", "b", "c", "d"], started, night(11), () => 0.9)).toBe(
      "b",
    );
    expect(pickNew([], started, night(12))).toBeNull();
  });

  it("in a short list starts with the one started longest ago", () => {
    const started: Started[] = [
      { night: night(10), item: "a" },
      { night: night(11), item: "b" },
      { night: night(12), item: "c" },
    ];
    expect(pickNew(["a", "b", "c"], started, night(13), () => 0.99)).toBe("a");
    // what is no longer in the list does not count
    expect(pickNew(["c", "d"], started, night(13), () => 0.99)).toBe("d");
  });

  it("keeps one start a night and a bounded history", () => {
    let started: Started[] = [];
    for (let i = 0; i < MAX_STARTED + 5; i++)
      started = withStart(started, `2025-${i}`, `x${i}`);
    expect(started).toHaveLength(MAX_STARTED);
    const twice = withStart(withStart([], night(1), "a"), night(1), "b");
    expect(twice).toEqual([{ night: night(1), item: "b" }]);
  });

  it("goes on from the top of the list after its end", () => {
    expect(wrapAround(["a", "b", "c", "d"], "c")).toEqual(["a", "b"]);
    expect(wrapAround(["a", "b"], "a")).toEqual([]);
    expect(wrapAround(["a", "b", "c"], "c", 1)).toEqual(["a"]);
  });

  it("chooses among the episodes not heard to the end, or all", () => {
    expect(
      episodeCandidates([
        { uri: "1", fully_played: true },
        { uri: "2", fully_played: false },
        { uri: "3" },
      ]),
    ).toEqual(["2", "3"]);
    expect(episodeCandidates([{ uri: "1", fully_played: true }])).toEqual([
      "1",
    ]);
  });

  it("reads the provider and id of a uri", () => {
    expect(partsOf("library://playlist/12")).toEqual({
      provider: "library",
      itemId: "12",
    });
    expect(partsOf("svc--a://podcast/x/y")).toEqual({
      provider: "svc--a",
      itemId: "x/y",
    });
    expect(partsOf("nope")).toBeNull();
  });
});

const rules: AccessRules = {
  streaming: new Set(["music", "talk"]),
  domainOf: domainFromId,
};
const on = (instance: string) => [{ instance, domain: domainFromId(instance) }];

describe("whether a choice can play for the user", () => {
  const child = ["music--kid", "builtin"];
  it("knows nothing without the user's sources or the item's", () => {
    expect(canPlayFor(on("talk--dad"), MediaType.PODCAST, null, rules)).toBe(
      "unknown",
    );
    expect(canPlayFor(null, MediaType.PODCAST, child, rules)).toBe("unknown");
  });
  it("lets a user with every source play anything", () => {
    expect(canPlayFor(on("talk--dad"), MediaType.PODCAST, [], rules)).toBe(
      "yes",
    );
  });
  it("needs the very account for a playlist, any account of it for the rest", () => {
    expect(canPlayFor(on("music--dad"), MediaType.PLAYLIST, child, rules)).toBe(
      "no",
    );
    expect(canPlayFor(on("music--dad"), MediaType.ALBUM, child, rules)).toBe(
      "yes",
    );
    expect(canPlayFor(on("talk--dad"), MediaType.PODCAST, child, rules)).toBe(
      "no",
    );
    expect(canPlayFor(on("music--kid"), MediaType.PLAYLIST, child, rules)).toBe(
      "yes",
    );
  });
  it("does not judge a local source", () => {
    expect(canPlayFor(on("builtin"), MediaType.PLAYLIST, child, rules)).toBe(
      "yes",
    );
  });
});

describe("get started", () => {
  it("knows bedtime names in Danish and English", () => {
    expect(bedtimeScore("Godnathistorier")).toBe(3);
    expect(bedtimeScore("Sleepy stories")).toBe(3);
    expect(bedtimeScore("Eventyr")).toBe(1);
    expect(bedtimeScore("Rolig musik")).toBe(1);
    expect(bedtimeScore("Hvid støj")).toBe(2);
    expect(bedtimeScore("Rock classics")).toBe(0);
    expect(bedtimeScore("Natur")).toBe(0);
  });

  it("finds the children's rooms by person or by a user's name", () => {
    const rooms = [
      { id: "r1", name: "Anna" },
      { id: "r2", name: "Room Ben" },
      { id: "r3", name: "Kitchen" },
      { id: "r4", name: "Playroom" },
    ];
    const users = [
      { user_id: "ua", username: "anna", display_name: null },
      { user_id: "ub", username: "b", display_name: "Ben" },
    ];
    expect(
      childRooms(rooms, users, { r4: "ua" }).map((x) => [x.room.id, x.user]),
    ).toEqual([
      ["r1", "ua"],
      ["r2", "ub"],
      ["r4", "ua"],
    ]);
  });

  const candidate = (
    uri: string,
    name: string,
    mediaType = MediaType.PLAYLIST,
  ): Candidate => ({
    uri,
    name,
    mediaType,
    sources: [],
    score: bedtimeScore(name),
  });

  it("ranks what can play first and picks up to three of those", () => {
    const list = [
      candidate("p1", "Eventyr"),
      candidate("p2", "Godnat historier"),
      candidate("p3", "Party"),
      candidate("p4", "Sleep sounds"),
      candidate("p5", "Stories", MediaType.PODCAST),
      candidate("p6", "Bedtime tales"),
    ];
    const p = propose({ id: "r", name: "R" }, "u", list, (c) =>
      c.uri === "p2" ? "no" : "yes",
    );
    expect(p.ranked.map((r) => r.candidate.uri)).toEqual([
      "p6",
      "p4",
      "p1",
      "p5",
      "p2",
    ]);
    expect(p.picked).toEqual(["p6", "p4", "p1"]);
    const b = setupFrom(p, "R");
    expect(b.rooms).toEqual(["r"]);
    expect(b.playAs).toBe("u");
    expect(b.order).toBe("rotate");
    expect(b.choices.map((c) => [c.uri, c.how])).toEqual([
      ["p6", "new"],
      ["p4", "new"],
      ["p1", "new"],
    ]);
  });
});
