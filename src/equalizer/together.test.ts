// What several features do to one speaker, one after the other or from two devices, against a
// speaker and an account that only exist in memory. Claude AI, 2026-12-20.
import { api, ConnectionState } from "@/plugins/api";
import {
  DSPFilterType,
  PlaybackState,
  type DSPConfig,
  type User,
} from "@/plugins/api/interfaces";
import { authManager } from "@/plugins/auth";
import { store } from "@/plugins/store";
import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent, h, ref } from "vue";
import { player } from "../../tests/fixtures/player";
import { user } from "../../tests/fixtures/user";
import { applyEq } from "./applyEq";
import { switchEvening } from "./evening/control";
import {
  DEFAULT_SOUND,
  isEvening,
  withEvening,
  withoutEvening,
} from "./evening/layer";
import { EVENING_PREFERENCE_KEY } from "./evening/store";
import { useLevels } from "./levels/useLevels";
import { trailingGainFilter } from "./limiter";
import { toParametricEq } from "./maDsp";
import { PENDING_KEY } from "./measure/pendingKey";
import {
  bareSpeaker,
  clearPendingDsp,
  hasPendingDsp,
  holdDsp,
} from "./measure/session";
import { emptyModel, newBand } from "./model";
import { putBackBefore, putOn } from "./rooms/applyRoom";
import { NO_CHAIN } from "./rooms/chain";
import { emptyRoom } from "./rooms/roomData";
import { giveBack } from "./taste/recover";
import { matchLevels, variantDsp } from "./taste/variants";
import { useAbTest } from "./useAbTest";

const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const model = (gain: number) => ({
  ...emptyModel(),
  preamp: -Math.abs(gain),
  bands: [{ ...newBand(100), gain }],
});
const own = (part: Partial<DSPConfig> = {}): DSPConfig => ({
  enabled: true,
  input_gain: 0,
  output_gain: 0,
  preset_id: null,
  filters: [toParametricEq(model(4))],
  ...part,
});
const evening = (c: DSPConfig) => withEvening(c, DEFAULT_SOUND);

let held: DSPConfig;
let server: User;
/** what another device does, which knows nothing of what this browser keeps */
async function elsewhere(act: () => Promise<unknown>) {
  const mine = localStorage.getItem(PENDING_KEY);
  localStorage.removeItem(PENDING_KEY);
  await act();
  if (mine) localStorage.setItem(PENDING_KEY, mine);
}

beforeEach(async () => {
  localStorage.clear();
  held = own();
  server = user({ preferences: {} });
  store.currentUser = copy(server);
  api.state.value = ConnectionState.INITIALIZED;
  api.players.a = player({
    player_id: "a",
    name: "Room",
    volume_level: 20,
    playback_state: PlaybackState.IDLE,
  });
  vi.spyOn(authManager, "hasScope").mockReturnValue(true);
  vi.spyOn(api, "getCurrentUserInfo").mockImplementation(async () =>
    copy(server),
  );
  vi.spyOn(api, "updateUser").mockImplementation(async (_id, updates) => {
    server = { ...server, preferences: copy(updates.preferences!) };
    return copy(server);
  });
  vi.spyOn(api, "getDSPConfig").mockImplementation(async () => copy(held));
  vi.spyOn(api, "saveDSPConfig").mockImplementation(
    async (_id, c) => (held = copy(c)),
  );
  vi.spyOn(api, "getDSPIRs").mockResolvedValue([]);
  vi.spyOn(api, "getDSPPresets").mockResolvedValue([]);
  vi.spyOn(api, "getPlayerConfigValue").mockResolvedValue(null as never);
  vi.spyOn(api, "savePlayerConfig").mockResolvedValue(undefined as never);
  await flushPromises();
});
afterEach(() => {
  clearPendingDsp();
  vi.useRealTimers();
  vi.restoreAllMocks();
  store.currentUser = undefined;
  api.state.value = ConnectionState.DISCONNECTED;
  delete api.players.a;
  localStorage.clear();
});

describe("a taste test in evening mode", () => {
  const taste = { bass: 3, treble: 1, warmth: 0 };
  function begin(original: DSPConfig) {
    const normal = withoutEvening(original);
    const sound = variantDsp(normal, taste, matchLevels(normal));
    const put = holdDsp("a", original, sound);
    held = copy(sound);
    return put;
  }

  it("gives evening mode back", async () => {
    const original = evening(own());
    await giveBack("a", original, begin(original));
    expect(held).toEqual(original);
    expect(hasPendingDsp()).toBe(false);
  });

  it("gives a DSP back that was off before evening mode", async () => {
    const off = own({ enabled: false, output_gain: -3 });
    const original = evening(off);
    await giveBack("a", original, begin(original));
    expect(withoutEvening(held)).toEqual(off);
    expect(isEvening(held)).toBe(true);
  });

  it("keeps a loudness set meanwhile, and evening mode with it", async () => {
    const original = evening(own());
    const put = begin(original);
    await elsewhere(() => useLevels().setLevels({ a: -4 }));
    await giveBack("a", original, put);
    expect(trailingGainFilter(withoutEvening(held).filters)?.gain).toBe(-4);
    expect(isEvening(held)).toBe(true);
    expect(
      withoutEvening(held).filters.filter(
        (f) => f.type === DSPFilterType.PARAMETRIC_EQ,
      ),
    ).toEqual(own().filters);
  });
});

describe("another device, while a speaker is measured", () => {
  it("switches evening mode on: the speaker's EQ still comes back", async () => {
    const bare = await bareSpeaker("a");
    await elsewhere(() => switchEvening("a", true));
    await bare.restore();
    expect(isEvening(held)).toBe(true);
    expect(withoutEvening(held)).toEqual(own());
  });

  it("switches evening mode off: it stays off", async () => {
    held = evening(own());
    const bare = await bareSpeaker("a");
    await elsewhere(() => switchEvening("a", false));
    await bare.restore();
    expect(held).toEqual(own());
  });

  it("turns it down: both the EQ and the new loudness stay", async () => {
    for (const before of [own(), evening(own())]) {
      held = copy(before);
      const bare = await bareSpeaker("a");
      await elsewhere(() => useLevels().setLevels({ a: -4 }));
      await bare.restore();
      expect(trailingGainFilter(withoutEvening(held).filters)?.gain).toBe(-4);
      expect(isEvening(held)).toBe(isEvening(before));
      await useLevels().setLevels({ a: 0 });
      expect(held).toEqual(before);
    }
  });

  it("puts another EQ on it: that one stays", async () => {
    const bare = await bareSpeaker("a");
    await elsewhere(() => putOn("a", model(-6), NO_CHAIN, "x"));
    const chosen = copy(held);
    await bare.restore();
    expect(held).toEqual(chosen);
  });
});

it("compares the normal sound in evening mode, and gives it back", async () => {
  vi.useFakeTimers();
  held = evening(own());
  const before = copy(held);
  let ab!: ReturnType<typeof useAbTest>;
  const page = mount(
    defineComponent({
      setup() {
        ab = useAbTest(ref("a"));
        return () => h("div");
      },
    }),
  );
  await ab.prepare();
  void ab.start();
  await vi.advanceTimersByTimeAsync(12_000);
  expect(isEvening(held)).toBe(false);
  void ab.toggle();
  await vi.advanceTimersByTimeAsync(12_000);
  // another device sees that evening mode comes back
  const { isTried } = await import("./evening/control");
  expect(isTried(held)).toBe(true);
  expect(
    held.filters
      .filter(
        (f) =>
          f.type !== DSPFilterType.GAIN &&
          f.type !== DSPFilterType.SAFETY_LIMITER,
      )
      .every((f) => !f.enabled),
  ).toBe(true);
  await ab.stop();
  expect(held).toEqual(before);
  page.unmount();
});

it("goes through all of them and ends where it began", async () => {
  const levels = useLevels();
  const off = own({ enabled: false, output_gain: 2 });
  for (const start of [own({ output_gain: 1 }), off]) {
    held = copy(start);
    const room = { ...emptyRoom(), before: { date: "", config: copy(start) } };
    await switchEvening("a", true);
    expect(await levels.setLevels({ a: -5 })).toEqual([]);
    await (await bareSpeaker("a")).restore();
    await putOn("a", model(-6), NO_CHAIN, "x");
    expect(isEvening(held)).toBe(false);
    await switchEvening("a", true);
    expect(await levels.setLevels({ a: -2 })).toEqual([]);
    await putBackBefore("a", room);
    expect(
      held.filters.filter(
        (f) =>
          f.type !== DSPFilterType.GAIN &&
          f.type !== DSPFilterType.SAFETY_LIMITER,
      ),
    ).toHaveLength(1);
    expect(trailingGainFilter(held.filters)?.gain).toBe(-2);
    await switchEvening("a", true);
    await levels.setLevels({ a: 0 });
    await switchEvening("a", false);
    expect(held).toEqual(start);
  }
});

it("keeps evening mode when a speaker does not take another EQ", async () => {
  held = evening(own());
  const before = copy(held);
  const save = vi.mocked(api.saveDSPConfig);
  const refuse = async () => {
    throw new Error("no");
  };
  save.mockImplementationOnce(refuse);
  await expect(putOn("a", model(-6), NO_CHAIN, "x")).rejects.toThrow();
  expect(held).toEqual(before);
  save.mockImplementationOnce(async (_id, c) => {
    held = copy(c);
    held.filters = held.filters.filter(
      (f) => f.type !== DSPFilterType.PARAMETRIC_EQ,
    );
    return held;
  });
  const [result] = await applyEq(model(-6), "x", ["a"]);
  expect(result.ok).toBe(false);
  expect(held).toEqual(before);
});

describe("the runner", () => {
  const limited = { before: 100, set: 30 };
  let changed: (evt: { object_id: string }) => void;
  beforeEach(() => {
    vi.resetModules();
    vi.useFakeTimers();
  });

  it("keeps the volume limit while evening mode is out for a test, and puts a lost DSP back", async () => {
    server.preferences = {
      [EVENING_PREFERENCE_KEY]: { limits: { a: limited } },
    };
    // the module is fresh, so are the api and the account it knows
    const { api } = await import("@/plugins/api");
    const { authManager } = await import("@/plugins/auth");
    const { store } = await import("@/plugins/store");
    vi.spyOn(authManager, "hasScope").mockReturnValue(true);
    vi.spyOn(api, "getCurrentUserInfo").mockImplementation(async () =>
      copy(server),
    );
    vi.spyOn(api, "getDSPConfig").mockImplementation(async () => copy(held));
    let online = true;
    vi.spyOn(api, "saveDSPConfig").mockImplementation(async (_id, c) => {
      if (!online) throw new Error("offline");
      return (held = copy(c));
    });
    vi.spyOn(api, "getPlayerConfigValue").mockResolvedValue(30 as never);
    const lift = vi
      .spyOn(api, "savePlayerConfig")
      .mockResolvedValue(undefined as never);
    vi.spyOn(api, "updateUser").mockImplementation(async (_id, u) => {
      server = { ...server, preferences: copy(u.preferences!) };
      return copy(server);
    });
    vi.spyOn(api, "subscribe").mockImplementation(((_e: never, f: never) => {
      changed = f;
      return () => undefined;
    }) as never);
    vi.stubGlobal("navigator", {
      ...navigator,
      locks: {
        request: async (
          _n: string,
          a: unknown,
          b?: (lock: unknown) => unknown,
        ) => (b ?? (a as () => unknown))({}),
      },
    });
    store.currentUser = copy(server);
    api.state.value = ConnectionState.INITIALIZED;
    held = evening(own());
    const before = copy(held);
    const session = await import("./measure/session");
    const { startEvening } = await import("./evening/runner");
    startEvening();

    const bare = await session.bareSpeaker("a");
    // seen from here, and from a device that keeps nothing of this speaker
    changed({ object_id: "a" });
    await vi.advanceTimersByTimeAsync(5000);
    const mine = localStorage.getItem(PENDING_KEY)!;
    localStorage.removeItem(PENDING_KEY);
    changed({ object_id: "a" });
    await vi.advanceTimersByTimeAsync(5000);
    localStorage.setItem(PENDING_KEY, mine);
    expect(lift).not.toHaveBeenCalled();

    online = false;
    await expect(bare.restore()).rejects.toThrow();
    online = true;
    await vi.advanceTimersByTimeAsync(15_000);
    expect(held).toEqual(before);
    expect(session.hasPendingDsp()).toBe(false);
    changed({ object_id: "a" });
    await vi.advanceTimersByTimeAsync(5000);
    expect(lift).not.toHaveBeenCalled();

    // really off: the speaker's own limit again
    held = own();
    changed({ object_id: "a" });
    await vi.advanceTimersByTimeAsync(5000);
    expect(lift).toHaveBeenCalledWith("a", { max_volume: 100 });
    vi.unstubAllGlobals();
    api.state.value = ConnectionState.DISCONNECTED;
  });
});
