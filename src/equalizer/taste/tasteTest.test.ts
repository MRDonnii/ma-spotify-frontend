// The listening test against a speaker that only exists in memory, and above all its way back:
// finished, stopped, closed in the middle, or without a connection. Claude AI, 2026-12-20.
import { api, ConnectionLostError, ConnectionState } from "@/plugins/api";
import {
  DSPFilterType,
  EventType,
  PlaybackState,
  type DSPConfig,
  type DSPFilter,
  type PlayerQueue,
} from "@/plugins/api/interfaces";
import { authManager } from "@/plugins/auth";
import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent, h, ref, type Ref } from "vue";
import { player } from "../../../tests/fixtures/player";
import { playerQueue } from "../../../tests/fixtures/playerQueue";
import { PENDING_KEY } from "../measure/pendingKey";
import { clearPendingDsp, hasPendingDsp } from "../measure/session";
import { restoreOnce } from "../menu";
import { useTasteTest, type TasteTest } from "./useTasteTest";

const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const OWN: DSPConfig = {
  enabled: true,
  input_gain: 0,
  output_gain: -2,
  preset_id: "p1",
  filters: [{ type: DSPFilterType.SAFETY_LIMITER, enabled: true, ceiling: -1 }],
};
let held: DSPConfig;
let saves: DSPConfig[];
let online: boolean;
/** how long the music is gone after a change */
let gap: number;
let test: TasteTest;
let unmount: () => void;
let starts: number;
let shown: Ref<string>;

const state = (s: PlaybackState) => {
  api.players.a = { ...api.players.a, playback_state: s };
};

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  held = copy(OWN);
  saves = [];
  online = true;
  gap = 600;
  starts = 0;
  api.state.value = ConnectionState.INITIALIZED;
  api.queues.a = playerQueue({ queue_id: "a", active: true }) as PlayerQueue;
  api.players.a = player({
    player_id: "a",
    name: "Room",
    available: true,
    active_source: "a",
    playback_state: PlaybackState.PLAYING,
  });
  vi.spyOn(api, "getDSPConfig").mockImplementation(async () => {
    if (!online) throw new ConnectionLostError();
    return copy(held);
  });
  vi.spyOn(api, "saveDSPConfig").mockImplementation(async (_id, c) => {
    if (!online) throw new ConnectionLostError();
    held = copy(c);
    saves.push(held);
    // as the server does: a speaker that plays is restarted, one that does not stays silent
    if (api.players.a.playback_state === PlaybackState.PLAYING) {
      setTimeout(() => state(PlaybackState.IDLE), 150);
      setTimeout(() => {
        starts++;
        state(PlaybackState.PLAYING);
      }, 150 + gap);
    }
    return held;
  });
  shown = ref("a");
  const wrapper = mount(
    defineComponent({
      setup() {
        test = useTasteTest(shown, ref(undefined));
        return () => h("div");
      },
    }),
  );
  unmount = () => wrapper.unmount();
});
afterEach(async () => {
  unmount();
  await vi.advanceTimersByTimeAsync(20_000);
  vi.useRealTimers();
  vi.restoreAllMocks();
  delete api.players.a;
  delete api.queues.a;
  api.state.value = ConnectionState.DISCONNECTED;
  localStorage.clear();
});

const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);
async function begin() {
  void test.start();
  await pass(2000);
}
/** Hears both, then answers. */
async function round(best: "more" | "same") {
  await pass(3500);
  void test.listen("B");
  await pass(gap + 5000);
  const { first, second } = test.pair!;
  const sum = (t: typeof first) => t.bass + t.treble + t.warmth;
  void test.choose(
    best === "same" ? "same" : sum(first) > sum(second) ? "A" : "B",
  );
  await pass(gap + 2000);
}

describe("the listening test", () => {
  it("finds a taste and leaves the speaker exactly as it was", async () => {
    await begin();
    expect(test.phase).toBe("round");
    expect(test.side).toBe("A");
    while (test.phase === "round") await round("more");
    expect(test.phase).toBe("result");
    expect(test.result?.kind).toBe("taste");
    expect(held).toEqual(OWN);
    expect(hasPendingDsp()).toBe(false);
    // two changes a round and one back
    expect(saves.length).toBeLessThanOrEqual(7 * 2 + 1);
  });

  it("takes no answer before both were heard", async () => {
    await begin();
    await pass(3500);
    void test.choose("A");
    await pass(100);
    expect(test.round).toBe(1);
    void test.listen("B");
    await pass(2500);
    void test.choose("B");
    await pass(100);
    expect(test.round).toBe(1);
  });

  it("asks less, with larger differences, where the break is long", async () => {
    gap = 6000;
    void test.start();
    await pass(8000);
    await round("more");
    expect(test.slow).toBe(true);
    expect(test.rounds).toBeLessThan(7);
  });

  it.each([0, 100, 500, 1500, 5000])(
    "stopped %i ms after a switch: the own sound is back",
    async (ms) => {
      await begin();
      void test.listen("B");
      await pass(ms);
      void test.stop();
      await pass(3000);
      expect(test.phase).toBe("intro");
      expect(held).toEqual(OWN);
      expect(hasPendingDsp()).toBe(false);
    },
  );

  it("closed in the middle of the start", async () => {
    void test.start();
    void test.stop();
    await pass(3000);
    expect(held).toEqual(OWN);
    expect(test.phase).toBe("intro");
  });

  it("left for another page, and a tab that closes", async () => {
    await begin();
    expect(held).not.toEqual(OWN);
    window.dispatchEvent(new Event("pagehide"));
    await flushPromises();
    expect(held).toEqual(OWN);
    await pass(3000);
    void test.stop();
    await pass(3000);
    expect(held).toEqual(OWN);
    expect(hasPendingDsp()).toBe(false);
    await begin();
    expect(held).not.toEqual(OWN);
    unmount();
    await pass(3000);
    expect(held).toEqual(OWN);
  });

  it("without a connection: put back as soon as there is one", async () => {
    await begin();
    online = false;
    api.state.value = ConnectionState.RECONNECTING;
    await pass(30_000);
    expect(test.stopped).toBe("lost");
    expect(test.waiting).toBe(true);
    expect(held).not.toEqual(OWN);
    online = true;
    api.state.value = ConnectionState.INITIALIZED;
    await pass(3000);
    expect(held).toEqual(OWN);
    expect(test.waiting).toBe(false);
    expect(hasPendingDsp()).toBe(false);
  });

  it("never starts music that was stopped", async () => {
    await begin();
    await pass(2000);
    state(PlaybackState.PAUSED);
    const before = starts;
    void test.stop();
    await pass(5000);
    expect(held).toEqual(OWN);
    expect(starts).toBe(before);
    expect(api.players.a.playback_state).toBe(PlaybackState.PAUSED);
    void test.start();
    await pass(5000);
    expect(held).toEqual(OWN);
  });

  it("gives up after ten minutes without an answer", async () => {
    await begin();
    await pass(11 * 60_000);
    expect(test.stopped).toBe("idle");
    expect(held).toEqual(OWN);
  });

  it("stops when the speaker joins a group", async () => {
    await begin();
    api.players.a = { ...api.players.a, synced_to: "b" };
    await pass(3000);
    expect(test.stopped).toBe("group");
    expect(held).toEqual(OWN);
  });
});

/** As another device does it: the server tells everyone. */
async function elsewhere(config: DSPConfig) {
  held = copy(config);
  api.signalEvent({
    event: EventType.PLAYER_DSP_CONFIG_UPDATED,
    object_id: "a",
    data: copy(config),
  });
  await pass(3000);
}
const CHOSEN: DSPConfig = { ...OWN, output_gain: -5, preset_id: null };
const LIMIT_LOUDNESS: DSPFilter = {
  type: DSPFilterType.GAIN,
  enabled: true,
  gain: -4,
};

describe("somebody else at the same speaker", () => {
  it("starts no second test from a sound of the first", async () => {
    await begin();
    const sound = copy(held);
    void test.stop();
    await pass(3000);
    held = sound;
    saves = [];
    await begin();
    expect(test.phase).toBe("intro");
    expect(test.stopped).toBe("busy");
    expect(saves).toEqual([]);
  });

  it.each([0, 400, 4000])(
    "keeps a version chosen elsewhere %i ms after a switch",
    async (ms) => {
      await begin();
      void test.listen("B");
      await pass(ms);
      await elsewhere(CHOSEN);
      expect(test.stopped).toBe("changed");
      expect(held).toEqual(CHOSEN);
      expect(hasPendingDsp()).toBe(false);
    },
  );

  it("keeps what was added on top of a sound of the test, without that sound", async () => {
    await begin();
    await elsewhere({ ...held, filters: [...held.filters, LIMIT_LOUDNESS] });
    expect(held.filters).toEqual([...OWN.filters, LIMIT_LOUDNESS]);
    expect(hasPendingDsp()).toBe(false);
  });

  it("puts a DSP that was off back whole, whatever was added", async () => {
    const off = { ...copy(OWN), enabled: false };
    held = copy(off);
    await begin();
    await elsewhere({ ...held, filters: [...held.filters, LIMIT_LOUDNESS] });
    expect(held).toEqual(off);
  });

  it("does not undo a choice made while this device had no connection", async () => {
    await begin();
    online = false;
    api.state.value = ConnectionState.RECONNECTING;
    await pass(10_000);
    held = copy(CHOSEN);
    online = true;
    api.state.value = ConnectionState.INITIALIZED;
    await pass(5000);
    expect(held).toEqual(CHOSEN);
    expect(hasPendingDsp()).toBe(false);
    expect(test.waiting).toBe(false);
  });
});

describe("the way back", () => {
  it("is exact when the last change was lost on the way", async () => {
    await begin();
    const before = copy(held);
    online = false;
    void test.listen("B");
    await pass(100);
    online = true;
    await pass(5000);
    expect(before).not.toEqual(OWN);
    expect(test.stopped).toBe("failed");
    expect(held).toEqual(OWN);
  });

  it("is over before closing counts as done, also without a connection", async () => {
    await begin();
    online = false;
    let closed = false;
    void test.stop().then(() => (closed = true));
    await pass(10_000);
    expect(closed).toBe(false);
    void test.stop();
    online = true;
    await pass(3000);
    expect(closed).toBe(true);
    expect(held).toEqual(OWN);
  });

  it("is found when the app opens again after it was killed", async () => {
    await begin();
    void test.listen("B");
    await pass(3000);
    expect(held).not.toEqual(OWN);
    // killed: nothing is left but what is kept in the browser
    const kept = localStorage.getItem(PENDING_KEY)!;
    clearPendingDsp();
    localStorage.setItem(PENDING_KEY, kept);
    // not by someone who may not change a speaker: the server would only refuse
    const may = vi.spyOn(authManager, "hasScope").mockReturnValue(false);
    restoreOnce();
    await pass(1000);
    expect(held).not.toEqual(OWN);
    may.mockReturnValue(true);
    restoreOnce();
    await vi.waitFor(() => expect(hasPendingDsp()).toBe(false));
    expect(held).toEqual(OWN);
  });

  it("follows when the page shows another speaker", async () => {
    await begin();
    shown.value = "b";
    await pass(3000);
    expect(held).toEqual(OWN);
    expect(test.phase).toBe("intro");
  });
});
