import BottomNavigation from "@/components/navigation/BottomNavigation.vue";
import { useCommandCenter } from "@/composables/useCommandCenter";
import { enableAutoUnmount, mount, type VueWrapper } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";

const { routeState, mockRouterPush, mockEmit } = vi.hoisted(() => ({
  routeState: { name: "discover" } as { name: string },
  mockRouterPush: vi.fn(),
  mockEmit: vi.fn(),
}));

vi.mock("vue-router", () => ({
  useRoute: () => routeState,
  useRouter: () => ({ push: mockRouterPush }),
}));

vi.mock("@/plugins/eventbus", () => ({
  eventbus: { emit: mockEmit },
}));

vi.mock("@/plugins/i18n", () => ({ $t: (key: string) => key }));

vi.mock("@/helpers/players", () => ({
  getPlayerDisplayName: (player: { name: string }) => player.name,
}));

vi.mock("@/plugins/store", async () => {
  const { reactive } = await vi.importActual<typeof import("vue")>("vue");
  return { store: reactive({ showPlayersMenu: false }) };
});

const { store } = await import("@/plugins/store");

enableAutoUnmount(afterEach);

/** Finds a bar item by its accessible name, so order changes cannot mislead. */
function itemNamed(wrapper: VueWrapper, name: string) {
  return wrapper
    .findAll("button")
    .find((button) => button.attributes("aria-label") === name)!;
}

function mountNavigation() {
  return mount(BottomNavigation, {
    global: {
      stubs: { PlayerBarPlayerButton: true },
      mocks: { $t: (key: string) => key },
    },
  });
}

afterEach(() => {
  routeState.name = "discover";
  store.showPlayersMenu = false;
  // the command center is app-wide singleton state
  useCommandCenter().close();
  vi.clearAllMocks();
});

describe("BottomNavigation", () => {
  it("orders the tabs Home, Search, Library, then the player", () => {
    const wrapper = mountNavigation();
    const order = wrapper
      .findAll("button, player-bar-player-button-stub")
      .map((element) => element.attributes("aria-label") ?? "player");

    // Spotify layout: four labelled tabs, the library replacing the menu
    expect(order).toEqual([
      "spotify.home",
      "search",
      "spotify.your_library",
      "player",
    ]);
  });

  it("prints a visible label on every tab", () => {
    const wrapper = mountNavigation();
    // Spotify layout: no icon-only ends any more, every tab shows its text
    const labels = wrapper
      .findAll("button")
      .map((button) => button.find(".mobile-navigation-label").text());

    expect(labels).toEqual(["spotify.home", "search", "library"]);
  });

  it("names the bar itself for landmark navigation", () => {
    const wrapper = mountNavigation();

    // $t is mocked to its key here, so a literal would mean an untranslated name
    expect(wrapper.get("nav").attributes("aria-label")).toBe("main_navigation");
  });

  it("marks the page you are on", () => {
    const wrapper = mountNavigation();
    const active = wrapper
      .findAll("button")
      .filter((button) => button.attributes("data-active") === "true")
      .map((button) => button.attributes("aria-label"));

    // Spotify layout: the discover page is the Home tab
    expect(active).toEqual(["spotify.home"]);
  });

  it("names the current page for assistive tech, not just by tint", () => {
    const wrapper = mountNavigation();
    const current = wrapper
      .findAll("button")
      .filter((button) => button.attributes("aria-current") === "page")
      .map((button) => button.attributes("aria-label"));

    expect(current).toEqual(["spotify.home"]);
  });

  it("opens the command center from search rather than a page", async () => {
    const wrapper = mountNavigation();
    const search = () => itemNamed(wrapper, "search");
    // the tint alone would leave its state invisible to a screen reader
    expect(search().attributes("aria-expanded")).toBe("false");

    await search().trigger("click");

    expect(useCommandCenter().isOpen.value).toBe(true);
    expect(mockRouterPush).not.toHaveBeenCalled();
    expect(search().attributes("aria-expanded")).toBe("true");
    expect(search().attributes("data-active")).toBe("true");
  });

  it("closes the command center on a second tap", async () => {
    const wrapper = mountNavigation();

    await itemNamed(wrapper, "search").trigger("click");
    await itemNamed(wrapper, "search").trigger("click");

    expect(useCommandCenter().isOpen.value).toBe(false);
  });

  it("hands the active state to an open player picker", async () => {
    const wrapper = mountNavigation();
    expect(wrapper.get("nav").attributes("data-picker-open")).toBe("false");

    store.showPlayersMenu = true;
    await wrapper.vm.$nextTick();

    // the styling keys off this, so the page underneath stops looking active
    expect(wrapper.get("nav").attributes("data-picker-open")).toBe("true");
  });

  it("closes the player picker when navigating away", async () => {
    store.showPlayersMenu = true;
    const wrapper = mountNavigation();

    await itemNamed(wrapper, "spotify.home").trigger("click");

    expect(mockRouterPush).toHaveBeenCalledWith({ name: "discover" });
    expect(store.showPlayersMenu).toBe(false);
  });

  it("opens the library from the library tab", async () => {
    store.showPlayersMenu = true;
    const wrapper = mountNavigation();

    // Spotify layout: the library tab replaces the sidebar menu button
    await itemNamed(wrapper, "spotify.your_library").trigger("click");

    expect(mockRouterPush).toHaveBeenCalledWith({ name: "library" });
    expect(store.showPlayersMenu).toBe(false);
    expect(mockEmit).not.toHaveBeenCalled();
  });
});
