import { mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { apiMock, storeMock, playMock } = vi.hoisted(() => ({
  apiMock: { playerCommandPlayPause: vi.fn() },
  storeMock: {} as Record<string, unknown>,
  playMock: vi.fn(),
}));

vi.mock("@/plugins/api", () => ({ api: apiMock, default: apiMock }));
vi.mock("@/plugins/store", () => ({ store: storeMock }));
vi.mock("@/helpers/media_item_actions", () => ({
  handleMediaItemClick: vi.fn(),
  handlePlayBtnClick: playMock,
}));
vi.mock("@/components/discover/editorialArtwork", () => ({
  itemArtwork: () => ({ image: "cover.jpg" }),
}));

import type { ItemMapping } from "@/plugins/api/interfaces";
import SpotifyShortcutTile from "./SpotifyShortcutTile.vue";

const item = (name: string) =>
  ({
    item_id: name,
    provider: "library",
    media_type: "playlist",
    name,
    uri: `library://playlist/${name}`,
  }) as unknown as ItemMapping;

function tile(state: string, source: string, active = true) {
  storeMock.activePlayer = { player_id: "p1" };
  storeMock.activePlayerQueue = { active, state, sources: [item(source)] };
  return mount(SpotifyShortcutTile, {
    props: { item: item("Mix") },
    global: { mocks: { $t: (key: string) => key } },
  });
}

describe("SpotifyShortcutTile", () => {
  beforeEach(() => vi.clearAllMocks());

  it("shows the bars and pauses the list that plays", async () => {
    const wrapper = tile("playing", "Mix");
    expect(wrapper.find(".sp-tile__bars").exists()).toBe(true);
    await wrapper.find("button").trigger("click");
    expect(apiMock.playerCommandPlayPause).toHaveBeenCalledWith("p1");
    expect(playMock).not.toHaveBeenCalled();
  });

  it("goes on with a paused list instead of starting over", async () => {
    const wrapper = tile("paused", "Mix");
    expect(wrapper.find(".sp-tile__bars").exists()).toBe(false);
    await wrapper.find("button").trigger("click");
    expect(apiMock.playerCommandPlayPause).toHaveBeenCalledWith("p1");
    expect(playMock).not.toHaveBeenCalled();
  });

  it.each([
    ["another list plays", "playing", "Other", true],
    ["the speaker plays something else", "playing", "Mix", false],
    ["the queue has stopped", "idle", "Mix", true],
  ])("starts the list when %s", async (_, state, source, active) => {
    const wrapper = tile(state, source, active);
    expect(wrapper.find(".sp-tile__bars").exists()).toBe(false);
    await wrapper.find("button").trigger("click");
    expect(playMock).toHaveBeenCalledTimes(1);
    expect(apiMock.playerCommandPlayPause).not.toHaveBeenCalled();
  });
});
