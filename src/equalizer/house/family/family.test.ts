// The family's music: the saved choice, who is shown by default, the row's title, what belongs
// to a member, the members' items put together, copying, and playing as a member.
// Claude AI, 2026-12-21.
import { api, ConnectionState } from "@/plugins/api";
import { MediaType, QueueOption, UserRole } from "@/plugins/api/interfaces";
import { authManager } from "@/plugins/auth";
import { store } from "@/plugins/store";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { album } from "../../../../tests/fixtures/album";
import { player } from "../../../../tests/fixtures/player";
import { playlist } from "../../../../tests/fixtures/playlist";
import { providerMapping } from "../../../../tests/fixtures/providerMapping";
import { user } from "../../../../tests/fixtures/user";

vi.mock("vue-sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}));
vi.mock("@/plugins/router", () => ({ default: { push: vi.fn() } }));

import { listFor, ownedAccounts } from "./api";
import { withFamily } from "./copy";
import {
  colourOf,
  defaultMembers,
  FAMILY_COLOURS,
  familyFromNewerApp,
  initialOf,
  joinNames,
  membersShown,
  packFamily,
  possessiveNames,
  readFamily,
} from "./data";
import {
  isBedtimeList,
  isOwnPlaylist,
  itemsOf,
  likedKey,
  memberItems,
  mergeItems,
  playsAs,
  type MemberListing,
} from "./items";
import { playItem } from "./play";

const onAccount = (instance: string, domain = "spotify") => [
  providerMapping({ provider_instance: instance, provider_domain: domain }),
];
const bedtimeLike = (name: string) => /godnat|sleep/i.test(name);
const listing = (o: Partial<MemberListing> = {}): MemberListing => ({
  playlists: [],
  albums: [],
  podcasts: [],
  audiobooks: [],
  likedCount: 0,
  bedtime: [],
  ...o,
});

describe("the saved choice", () => {
  it("reads null members until chosen, keeps unknown fields and drops broken members", () => {
    expect(readFamily(undefined)).toEqual({ members: null, title: null });
    const s = readFamily({
      v: 1,
      extra: 5,
      title: "  Our music ",
      members: [
        { user: "a", colour: "#123456", initial: "AB", note: "x" },
        { user: "a" },
        { user: "" },
        "b",
        { user: "c", colour: "red", initial: "  " },
      ],
    });
    expect(s.extra).toBe(5);
    expect(s.title).toBe("Our music");
    expect(s.members).toEqual([
      { user: "a", colour: "#123456", initial: "AB", note: "x" },
      { user: "c", colour: null, initial: null },
    ]);
    expect(packFamily(s).v).toBe(1);
    expect(familyFromNewerApp({ v: 2 })).toBe(true);
    expect(familyFromNewerApp({ v: 1 })).toBe(false);
  });

  it("gives colours in turn and the first letter of the name", () => {
    expect(colourOf({ colour: null }, 1)).toBe(FAMILY_COLOURS[1]);
    expect(colourOf({ colour: null }, FAMILY_COLOURS.length)).toBe(
      FAMILY_COLOURS[0],
    );
    expect(colourOf({ colour: "#000000" }, 1)).toBe("#000000");
    expect(initialOf({ initial: null }, "åse")).toBe("Å");
    expect(initialOf({ initial: "Xy" }, "åse")).toBe("Xy");
    expect(initialOf({ initial: null }, null)).toBe("?");
  });

  it("shows by default the users without admin rights who own a streaming account", () => {
    const users = [
      user({ user_id: "parent", role: UserRole.ADMIN }),
      user({ user_id: "kid1" }),
      user({ user_id: "kid2" }),
      user({ user_id: "off", enabled: false }),
      user({ user_id: "ha", role: UserRole.SERVICE }),
      user({ user_id: "guest", role: UserRole.GUEST }),
      user({ user_id: "me" }),
    ];
    const owns = (u: string) => u !== "kid2";
    expect(defaultMembers(users, owns, "me")).toEqual(["kid1"]);
    expect(defaultMembers(null, owns, "me")).toEqual([]);
    expect(defaultMembers(users, null, "me")).toEqual([]);
    expect(
      membersShown({ members: null, title: null }, ["kid1"]).map((m) => m.user),
    ).toEqual(["kid1"]);
    expect(membersShown({ members: [], title: null }, ["kid1"])).toEqual([]);
  });

  it("makes the title from the names in Danish and English", () => {
    expect(joinNames(["A"], "og")).toBe("A");
    expect(joinNames(["A", "B", "C"], "and")).toBe("A, B and C");
    expect(possessiveNames(["Ana", "Bo"], "og", "da")).toBe("Ana og Bos");
    expect(possessiveNames(["Ana", "Klaus"], "og", "da")).toBe("Ana og Klaus'");
    expect(possessiveNames(["Ana", "Bo"], "and", "en")).toBe("Ana and Bo's");
    expect(possessiveNames([], "and", "en")).toBe("");
  });

  it("copies the members and title over the other user's choice, unknown fields kept", () => {
    const out = withFamily(
      { v: 1, other: true, title: "old", members: [{ user: "x" }] },
      { members: [{ user: "a", colour: null, initial: null }], title: null },
    );
    expect(out).toEqual({
      v: 1,
      other: true,
      title: null,
      members: [{ user: "a", colour: null, initial: null }],
    });
  });
});

describe("what belongs to a member", () => {
  const owned = new Set(["spotify--kid"]);

  it("takes their own playlists: owned, liked, or on their own account", () => {
    const own = playlist({ access: { owner: "kid" } as never });
    const someoneElses = playlist({ access: { owner: "dad" } as never });
    const liked = playlist({ favorite: true });
    const onTheirs = playlist({ provider_mappings: onAccount("spotify--kid") });
    const onDads = playlist({ provider_mappings: onAccount("spotify--dad") });
    expect(isOwnPlaylist(own, "kid", owned)).toBe(true);
    expect(isOwnPlaylist(someoneElses, "kid", owned)).toBe(false);
    expect(isOwnPlaylist(liked, "kid", owned)).toBe(true);
    expect(isOwnPlaylist(onTheirs, "kid", owned)).toBe(true);
    expect(isOwnPlaylist(onDads, "kid", owned)).toBe(false);
    // accounts unknown: any they see, but not a Music Assistant playlist of the home
    expect(isOwnPlaylist(onDads, "kid", null)).toBe(true);
    const home = playlist({
      provider_mappings: onAccount("builtin", "builtin"),
    });
    expect(isOwnPlaylist(home, "kid", null)).toBe(false);
  });

  it("takes the home's bedtime playlists by name", () => {
    const home = (name: string) =>
      playlist({ name, provider_mappings: onAccount("builtin", "builtin") });
    expect(isBedtimeList(home("Godnat – historier"), bedtimeLike)).toBe(true);
    expect(isBedtimeList(home("Party"), bedtimeLike)).toBe(false);
    const streamed = playlist({
      name: "Godnat",
      provider_mappings: onAccount("spotify--kid"),
    });
    expect(isBedtimeList(streamed, bedtimeLike)).toBe(false);
  });

  it("lists bedtime first, then liked songs, playlists and likes", () => {
    const listed = memberItems(
      listing({
        playlists: [
          playlist({
            item_id: "1",
            name: "Mine",
            access: { owner: "kid" } as never,
          }),
          playlist({
            item_id: "2",
            name: "Godnat",
            provider_mappings: onAccount("builtin", "builtin"),
          }),
          playlist({
            item_id: "3",
            name: "Dad's",
            provider_mappings: onAccount("spotify--dad"),
          }),
        ],
        albums: [album({ item_id: "7", name: "Liked album" })],
        likedCount: 3,
        bedtime: [
          {
            uri: "library://podcast/5",
            name: "Story",
            mediaType: MediaType.PODCAST,
            item: null,
          },
        ],
      }),
      "kid",
      owned,
      bedtimeLike,
      "Liked songs",
    );
    const items = mergeItems([listed], ["kid"]);
    expect(items.map((x) => [x.key, x.reason])).toEqual([
      ["library://podcast/5", "bedtime"],
      ["library://playlist/2", "bedtime"],
      [likedKey("kid"), "liked"],
      ["library://playlist/1", "own"],
      ["library://album/7", "favourite"],
    ]);
  });

  it("puts the members' items together once, with every owner, ordered by reason", () => {
    const a = memberItems(
      listing({
        playlists: [playlist({ item_id: "1", favorite: true })],
        likedCount: 1,
      }),
      "a",
      null,
      bedtimeLike,
      "Liked",
    );
    const b = memberItems(
      listing({
        playlists: [playlist({ item_id: "1", favorite: true })],
        bedtime: [
          {
            uri: "library://playlist/1",
            name: "x",
            mediaType: MediaType.PLAYLIST,
            item: null,
          },
        ],
      }),
      "b",
      null,
      bedtimeLike,
      "Liked",
    );
    const all = mergeItems([b, a], ["a", "b"]);
    expect(all.map((x) => [x.key, x.reason, x.owners])).toEqual([
      ["library://playlist/1", "bedtime", ["a", "b"]],
      [likedKey("a"), "liked", ["a"]],
    ]);
    expect(itemsOf(all, "b").map((x) => x.key)).toEqual([
      "library://playlist/1",
    ]);
    expect(playsAs(all[0], "b")).toBe("b");
    expect(playsAs(all[0], "nobody")).toBe("a");
  });

  it("knows the accounts each user owns", () => {
    expect(ownedAccounts(null)).toBeNull();
    const map = ownedAccounts([
      { instance_id: "spotify--k", access: { owner: "k" } },
      { instance_id: "tidal--k", access: { owner: "k" } },
      { instance_id: "spotify--home", access: { owner: null } },
      { instance_id: "radio", access: null },
    ] as never);
    expect([...(map?.get("k") ?? [])]).toEqual(["spotify--k", "tidal--k"]);
    expect(map?.size).toBe(1);
  });
});

describe("playing as a member", () => {
  beforeEach(() => {
    store.currentUser = user({ user_id: "parent", role: UserRole.ADMIN });
    api.state.value = ConnectionState.INITIALIZED;
    api.players.kids = player({ player_id: "kids", name: "Kids" });
    store.activePlayerId = "kids";
    vi.spyOn(authManager, "hasScope").mockReturnValue(true);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    store.activePlayerId = undefined;
    delete api.players.kids;
  });

  it("plays an item in the chosen room with the argument user", async () => {
    const send = vi.spyOn(api, "sendCommand").mockResolvedValue(undefined);
    const ok = await playItem(
      {
        key: "spotify://playlist/x",
        uri: "spotify://playlist/x",
        name: "Mine",
        mediaType: MediaType.PLAYLIST,
      },
      "kid",
      "Kid",
      { shuffle: true },
    );
    expect(ok).toBe(true);
    expect(send).toHaveBeenCalledWith(
      "player_queues/play_media",
      expect.objectContaining({
        queue_id: "kids",
        media: "spotify://playlist/x",
        option: QueueOption.REPLACE,
        shuffle: true,
        user: "kid",
      }),
      { suppressGlobalError: true },
    );
  });

  it("plays liked songs as the member's own list, from a place in it", async () => {
    const send = vi
      .spyOn(api, "sendCommand")
      .mockImplementation(async (command: string) =>
        command === "music/tracks/library_items"
          ? ([{ uri: "t://1" }, { uri: "t://2" }, { uri: "t://3" }] as never)
          : (undefined as never),
      );
    await playItem(
      {
        key: likedKey("kid"),
        uri: "",
        name: "Liked",
        mediaType: MediaType.PLAYLIST,
      },
      "kid",
      "Kid",
      { from: 1 },
    );
    expect(send).toHaveBeenCalledWith(
      "music/tracks/library_items",
      expect.objectContaining({ favorite: true, user: "kid" }),
      { suppressGlobalError: true },
    );
    expect(send).toHaveBeenCalledWith(
      "player_queues/play_media",
      expect.objectContaining({ media: ["t://2", "t://3"], user: "kid" }),
      { suppressGlobalError: true },
    );
  });

  it("does not play without a room or without the right to play as others", async () => {
    const send = vi.spyOn(api, "sendCommand").mockResolvedValue(undefined);
    const item = {
      key: "u://1",
      uri: "u://1",
      name: "x",
      mediaType: MediaType.ALBUM,
    };
    vi.mocked(authManager.hasScope).mockReturnValue(false);
    expect(await playItem(item, "kid", "Kid")).toBe(false);
    vi.mocked(authManager.hasScope).mockReturnValue(true);
    store.activePlayerId = undefined;
    expect(await playItem(item, "kid", "Kid")).toBe(false);
    expect(send).not.toHaveBeenCalled();
  });
});

describe("listFor", () => {
  afterEach(() => vi.restoreAllMocks());

  it("reads every list as the member and notes the kinds that failed", async () => {
    const send = vi
      .spyOn(api, "sendCommand")
      .mockImplementation(async (command: string) => {
        if (command === "music/podcasts/library_items")
          throw new Error("no access");
        return [];
      });
    const got = await listFor("kid", []);
    expect(got.incomplete).toEqual(["podcasts"]);
    expect(send.mock.calls.length).toBeGreaterThan(0);
    for (const call of send.mock.calls)
      expect((call[1] as { user: string }).user).toBe("kid");
  });

  it("throws when the playlists cannot be read", async () => {
    vi.spyOn(api, "sendCommand").mockRejectedValue(new Error("denied"));
    await expect(listFor("kid", [])).rejects.toThrow("denied");
  });
});
