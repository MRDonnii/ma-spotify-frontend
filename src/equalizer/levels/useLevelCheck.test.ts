// One room of a round, with a speaker and a microphone that only exist here: the volume is the
// same for all and goes back, nothing is left playing, and a changed volume does not count.
// Claude AI, 2026-12-20.
import { api } from "@/plugins/api";
import { PlaybackState, type User } from "@/plugins/api/interfaces";
import { store } from "@/plugins/store";
import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { defineComponent, h, ref } from "vue";
import { player } from "../../../tests/fixtures/player";
import { user } from "../../../tests/fixtures/user";
import { RESPONSE_FREQS, type Analysis } from "../measure/analysis";
import { useLevelCheck, type LevelCheckFlow } from "./useLevelCheck";

const session = vi.hoisted(() => ({ measurePosition: vi.fn() }));
vi.mock("../measure/session", () => ({
  ...session,
  hasPendingDsp: () => false,
  restorePendingDsp: async () => null,
  silence: async () => undefined,
  wakeSpeaker: async () => undefined,
}));
vi.mock("../measure/testQueue", () => ({
  rememberQueue: async () => null,
  tidyQueue: async () => void calls.push("tidy"),
}));
vi.mock("../measure/recorder", () => ({
  micAvailable: () => true,
  micProblem: () => "other",
}));
const raw = {
  autoGainControl: false,
  noiseSuppression: false,
  echoCancellation: false,
};
const mic = { label: "Microphone", settings: raw as MediaTrackSettings };
vi.mock("../measure/useMicrophone", () => ({
  useMicrophone: () => {
    const open = ref<typeof mic | null>(mic);
    return {
      mic: open,
      start: async () => ((open.value = mic), true),
      close: async () => void (open.value = null),
    };
  },
}));

const heard = (level: number): Analysis =>
  ({
    response: RESPONSE_FREQS.map(() => level),
    problem: null,
  }) as unknown as Analysis;
let server: User;
let calls: string[];
let flow: LevelCheckFlow;
let unmount: () => void;

/** Runs something as a page would; returns how to leave it. */
function use(setup: () => void): () => void {
  const page = defineComponent({
    setup() {
      setup();
      return () => h("div");
    },
  });
  const wrapper = mount(page);
  return () => wrapper.unmount();
}

beforeEach(() => {
  vi.useFakeTimers();
  calls = [];
  server = user({ preferences: {} });
  store.currentUser = structuredClone(server);
  for (const id of ["a", "b"])
    api.players[id] = player({
      player_id: id,
      volume_level: 20,
      volume_control: "native",
      playback_state: PlaybackState.IDLE,
    });
  vi.spyOn(api, "getCurrentUserInfo").mockImplementation(async () =>
    structuredClone(server),
  );
  vi.spyOn(api, "updateUser").mockImplementation(async (_id, updates) => {
    server = {
      ...server,
      preferences: JSON.parse(JSON.stringify(updates.preferences)),
    };
    return structuredClone(server);
  });
  vi.spyOn(api, "getPlayerConfigValue").mockResolvedValue(null);
  vi.spyOn(api, "getDSPConfig").mockResolvedValue({
    enabled: true,
    input_gain: 0,
    output_gain: -5,
    filters: [],
  });
  vi.spyOn(api, "playerCommandVolumeSet").mockImplementation(async (id, v) => {
    calls.push(`volume ${v}`);
    api.players[id].volume_level = v;
  });
  vi.spyOn(api, "queueCommandStop").mockImplementation(async () => {
    calls.push("stop");
  });
  session.measurePosition.mockImplementation(async () => {
    calls.push("measure");
    return heard(-35);
  });
  unmount = use(() => {
    flow = useLevelCheck(() => calls.push("checked"));
  });
});
afterEach(() => {
  unmount();
  vi.useRealTimers();
  vi.restoreAllMocks();
  localStorage.clear();
  delete api.players.a;
  delete api.players.b;
});
async function measure() {
  const running = flow.measureNext();
  await vi.runAllTimersAsync();
  await running;
  await flushPromises();
}

it("checks a room at the round's volume and leaves it silent and as it was", async () => {
  flow.choose("a");
  await measure();
  await measure();
  expect(calls).toEqual([
    "volume 30",
    "measure",
    "measure",
    "stop",
    "volume 20",
    "tidy",
    "checked",
  ]);
  expect(flow.step).toBe("rooms");
  expect(flow.begun).toBe(true);
  // the volume is fixed for the rest of the round
  flow.volume = 60;
  expect(flow.volume).toBe(30);
  // what the DSP took off is not part of the room
  const saved = server.preferences?.equalizer_levels as {
    checks: Record<string, { db: string; spread: number }>;
  };
  const { readLevels } = await import("./levelData");
  expect(readLevels(saved).checks.a.db[100]).toBeCloseTo(-30, 1);
});

it("does not count a room whose volume was changed meanwhile", async () => {
  session.measurePosition.mockImplementation(async () => {
    api.players.a.volume_level = 45;
    return heard(-35);
  });
  flow.choose("a");
  await measure();
  expect(flow.moved).toBe(true);
  expect(flow.done).toHaveLength(0);
  expect(flow.begun).toBe(false);
  expect(api.players.a.volume_level).toBe(20);
});

it("puts everything back when measuring fails or the page is left", async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  session.measurePosition.mockRejectedValueOnce(new Error("no"));
  flow.choose("a");
  await measure();
  expect(calls).toEqual(["volume 30", "stop", "volume 20", "tidy"]);

  calls = [];
  plays();
  void flow.measureNext();
  await vi.advanceTimersByTimeAsync(2000);
  unmount();
  await vi.runAllTimersAsync();
  expect(calls).toEqual(["volume 30", "stop", "volume 20", "tidy"]);
});

/** A test sound that plays until it is stopped. */
const plays = () =>
  session.measurePosition.mockImplementation(
    (_mic, _id, _progress, _keep, signal: AbortSignal) =>
      new Promise((_resolve, reject) =>
        signal.addEventListener("abort", () => reject(new Error("stopped"))),
      ),
  );

it("can be stopped, and keeps the place that was heard", async () => {
  flow.choose("a");
  await measure();
  plays();
  void flow.measureNext();
  await vi.advanceTimersByTimeAsync(10);
  expect(flow.stoppable).toBe(true);
  calls = [];
  flow.stop();
  await vi.runAllTimersAsync();
  expect(calls).toEqual(["stop"]);
  expect(flow.busy).toBe(false);
  expect(flow.done).toHaveLength(1);
  await flow.back();
  expect(api.players.a.volume_level).toBe(20);
});

it("sends everything at once when the tab closes", async () => {
  plays();
  flow.choose("a");
  void flow.measureNext();
  await vi.advanceTimersByTimeAsync(2000);
  calls = [];
  window.dispatchEvent(new Event("pagehide"));
  // without waiting for any answer
  expect(calls).toContain("stop");
  expect(calls.at(-1)).toBe("volume 20");
});

it("does not change the volume when it is closed while the speaker is made ready", async () => {
  flow.choose("a");
  void flow.measureNext();
  await vi.advanceTimersByTimeAsync(100);
  void flow.close();
  await vi.runAllTimersAsync();
  expect(api.players.a.volume_level).toBe(20);
  expect(calls).not.toContain("measure");
  expect(localStorage.getItem("sp-eq-level-volume")).toBeNull();
});

it("does not put two places together when the EQ was changed between them", async () => {
  flow.choose("a");
  await measure();
  vi.mocked(api.getDSPConfig).mockResolvedValue({
    enabled: true,
    input_gain: 0,
    output_gain: 0,
    filters: [],
  });
  await measure();
  expect(flow.done).toHaveLength(1);
  expect(flow.begun).toBe(false);
});

it("does not play into a group the speaker joined between two places", async () => {
  flow.choose("a");
  await measure();
  api.players.a.group_members = ["a", "b"];
  calls = [];
  await measure();
  expect(calls).not.toContain("measure");
  expect(api.players.a.volume_level).toBe(20);
});

it("opens the microphone again after it failed", async () => {
  flow.choose("a");
  session.measurePosition.mockRejectedValueOnce(new Error("no"));
  await measure();
  expect(flow.mic).toBeNull();
  expect(flow.canMeasure).toBe(true);
  await measure();
  expect(flow.done).toHaveLength(1);
});

it("refuses a microphone the browser adjusts", () => {
  expect(flow.canGoOn).toBe(true);
  mic.settings = { ...raw, autoGainControl: true };
  let other: LevelCheckFlow | undefined;
  const leave = use(() => {
    other = useLevelCheck(() => undefined);
  });
  expect(other?.canGoOn).toBe(false);
  mic.settings = raw;
  leave();
});
