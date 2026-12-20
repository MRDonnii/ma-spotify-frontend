// What must hold around a measurement: it never hangs, the speaker is silent when it ends, its
// DSP and queue come back, and nothing newer is overwritten. Claude AI, 2026-12-20.
import { api } from "@/plugins/api";
import { ApiCommandError } from "@/plugins/api/errors";
import {
  PlaybackState,
  type DSPConfig,
  type PlayerQueue,
  type QueueItem,
} from "@/plugins/api/interfaces";
import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent, h, reactive, ref } from "vue";
import { player } from "../../../tests/fixtures/player";
import { useAbTest } from "../useAbTest";
import { RESPONSE_FREQS } from "./analysis";
import { PENDING_KEY } from "./pendingKey";
import { isHeadset, openMic } from "./recorder";
import {
  bareSpeaker,
  hasPendingDsp,
  holdDsp,
  restorePendingDsp,
  worthLonger,
} from "./session";
import { rememberQueue, tidyQueue } from "./testQueue";
import { useMeasureFlow, type Measured } from "./useMeasureFlow";

const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const tone = (bass_level: number): DSPConfig =>
  ({
    enabled: true,
    input_gain: 0,
    output_gain: 0,
    filters: [{ type: "tone_control", enabled: true, bass_level }],
  }) as unknown as DSPConfig;

const withPeak = (): DSPConfig =>
  ({
    ...tone(0),
    filters: [
      {
        type: "parametric_eq",
        enabled: true,
        preamp: 0,
        per_channel_preamp: {},
        bands: [
          {
            type: "peak",
            frequency: 1000,
            q: 1,
            gain: 6,
            enabled: true,
            channel: "ALL",
          },
        ],
      },
    ],
  }) as unknown as DSPConfig;

/** the DSP of each speaker */
let dsp: Record<string, DSPConfig>;
let save: ReturnType<typeof vi.fn>;
let events: string[];
const setState = (s: PlaybackState) => {
  api.players.a.playback_state = s;
};

beforeEach(() => {
  vi.useFakeTimers();
  events = [];
  dsp = { a: tone(3), b: tone(1) };
  api.players.a = player({
    player_id: "a",
    playback_state: PlaybackState.IDLE,
    volume_level: 30,
  });
  vi.spyOn(api, "getDSPConfig").mockImplementation(async (id) => copy(dsp[id]));
  save = vi.fn(async (id: string, c: DSPConfig) => {
    events.push("save");
    return (dsp[id] = copy(c));
  });
  vi.spyOn(api, "saveDSPConfig").mockImplementation(save as never);
  vi.spyOn(api, "queueCommandStop").mockImplementation(async () => {
    events.push("stop");
    setState(PlaybackState.IDLE);
  });
  vi.spyOn(api, "getPlayerConfigValue").mockResolvedValue(null as never);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
  delete api.players.a;
});

describe("a DSP that was never put back", () => {
  const cutOff = async () => {
    await bareSpeaker("a");
    // the tab is gone: only what is stored is left
    const stored = localStorage.getItem(PENDING_KEY)!;
    holdDsp("x", tone(0), tone(0)).changed(tone(0));
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    await restorePendingDsp();
    const { clearPendingDsp } = await import("./session");
    clearPendingDsp();
    localStorage.setItem(PENDING_KEY, stored);
  };

  it("comes back while the speaker still plays without it", async () => {
    await cutOff();
    expect(await restorePendingDsp()).toBe("a");
    expect(dsp.a).toEqual(tone(3));
    expect(hasPendingDsp()).toBe(false);
  });

  it("never overwrites what was chosen since", async () => {
    await cutOff();
    dsp.a = tone(-9);
    expect(await restorePendingDsp()).toBeNull();
    expect(dsp.a).toEqual(tone(-9));
    expect(hasPendingDsp()).toBe(false);
  });

  it("from an older version comes back only over a speaker without filters", async () => {
    const old = JSON.stringify({ playerId: "a", config: tone(3) });
    localStorage.setItem(PENDING_KEY, old);
    dsp.a = tone(-9);
    expect(await restorePendingDsp()).toBeNull();
    localStorage.setItem(PENDING_KEY, old);
    dsp.a = { ...tone(3), filters: [] };
    expect(await restorePendingDsp()).toBe("a");
    expect(dsp.a).toEqual(tone(3));
    // switched off as it left it, or with other filters chosen since
    localStorage.setItem(PENDING_KEY, old);
    dsp.a = { ...tone(3), enabled: false };
    expect(await restorePendingDsp()).toBe("a");
    localStorage.setItem(PENDING_KEY, old);
    dsp.a = { ...tone(-9), enabled: false };
    expect(await restorePendingDsp()).toBeNull();
    expect(dsp.a).toEqual({ ...tone(-9), enabled: false });
  });

  it("is kept while the server is away, and dropped when it is refused", async () => {
    await cutOff();
    save.mockRejectedValueOnce(new Error("offline"));
    expect(await restorePendingDsp()).toBeNull();
    expect(hasPendingDsp()).toBe(true);
    save.mockRejectedValueOnce(new ApiCommandError("unknown response", 1));
    vi.spyOn(api, "getDSPIRs").mockResolvedValue([]);
    await restorePendingDsp();
    expect(hasPendingDsp()).toBe(false);
  });

  it("goes first when the speaker is measured again", async () => {
    await cutOff();
    const again = await bareSpeaker("a");
    expect(again.config).toEqual(tone(3));
    await again.restore();
    expect(dsp.a).toEqual(tone(3));
  });

  it("is left alone while it is in use, here and in another tab", async () => {
    const bare = await bareSpeaker("a");
    expect(await restorePendingDsp()).toBeNull();
    expect(dsp.a).not.toEqual(tone(3));
    await bare.restore();
    await cutOff();
    vi.stubGlobal("navigator", {
      locks: {
        request: async (
          _name: string,
          _options: unknown,
          task: (lock: null) => unknown,
        ) => task(null),
      },
    });
    expect(await restorePendingDsp()).toBeNull();
    expect(hasPendingDsp()).toBe(true);
  });

  it("does not undo a change made during the measurement", async () => {
    const bare = await bareSpeaker("a");
    dsp.a = tone(-9);
    await bare.restore();
    expect(dsp.a).toEqual(tone(-9));
    expect(hasPendingDsp()).toBe(false);
  });

  it("is named by an A/B test at every switch", async () => {
    setState(PlaybackState.PLAYING);
    const own = (dsp.a = withPeak());
    let ab!: ReturnType<typeof useAbTest>;
    const view = mount(
      defineComponent(() => {
        ab = useAbTest(ref("a"));
        return () => h("div");
      }),
    );
    await ab.prepare();
    for (const act of [ab.start, ab.toggle]) {
      const done = act();
      await vi.advanceTimersByTimeAsync(2000);
      await done;
    }
    const { temporary } = JSON.parse(localStorage.getItem(PENDING_KEY)!);
    expect(temporary).toContainEqual(dsp.a);
    await ab.stop();
    expect(dsp.a).toEqual(own);
    view.unmount();
  });
});

describe("the microphone", () => {
  let push: (samples: number) => void;
  let track: EventTarget & { stop: unknown };
  let closed: number;
  let failModule = false;
  beforeEach(() => {
    failModule = false;
    closed = 0;
    track = Object.assign(new EventTarget(), {
      label: "Phone",
      stop: vi.fn(),
      getSettings: () => ({ noiseSuppression: true, sampleRate: 48000 }),
    });
    const port = { postMessage: () => undefined, onmessage: null as unknown };
    push = (n) =>
      (port.onmessage as (e: unknown) => void)({
        data: new Float32Array(n).fill(0.1),
      });
    const node = { connect: () => undefined };
    vi.stubGlobal(
      "AudioContext",
      class {
        sampleRate = 48000;
        state = "running";
        destination = node;
        audioWorklet = {
          addModule: async () => {
            if (failModule) throw new Error("no module");
          },
        };
        createMediaStreamSource = () => node;
        createAnalyser = () => ({ ...node, fftSize: 0 });
        createGain = () => ({ ...node, gain: { value: 1 } });
        resume = async () => undefined;
        close = async () => {
          closed++;
        };
      },
    );
    vi.stubGlobal(
      "AudioWorkletNode",
      class {
        port = port;
        connect = () => undefined;
      },
    );
    vi.stubGlobal("navigator", {
      mediaDevices: {
        getUserMedia: async () => ({
          getTracks: () => [track],
          getAudioTracks: () => [track],
        }),
      },
    });
  });
  const feed = async (seconds: number) => {
    for (let i = 0; i < seconds * 10; i++) {
      push(4800);
      await vi.advanceTimersByTimeAsync(100);
    }
  };

  it("delivers a whole recording", async () => {
    const mic = await openMic();
    const recording = mic.record(2);
    await feed(2.2);
    expect(await recording).toHaveLength(96000);
    expect(mic.processed).toBe(true);
    expect(mic.headset).toBe(false);
  });

  it("fails when the samples stop, instead of waiting for ever", async () => {
    const mic = await openMic();
    const recording = expect(mic.record(15)).rejects.toThrow(/interrupted/);
    await feed(5);
    await vi.advanceTimersByTimeAsync(4000);
    await recording;
  });

  it("fails when it is unplugged or closed", async () => {
    const mic = await openMic();
    const unplugged = expect(mic.record(15)).rejects.toThrow();
    track.dispatchEvent(new Event("ended"));
    await unplugged;
    const closing = expect(mic.record(15)).rejects.toThrow();
    await mic.close();
    await closing;
  });

  it("is not disturbed by a recording that was given up", async () => {
    const mic = await openMic();
    const first = expect(mic.record(2)).rejects.toThrow();
    await feed(1);
    const second = mic.record(2);
    await first;
    await feed(2.2);
    expect(await second).toHaveLength(96000);
  });

  it("is released when opening fails halfway", async () => {
    failModule = true;
    await expect(openMic()).rejects.toThrow("no module");
    expect(track.stop).toHaveBeenCalled();
    expect(closed).toBe(1);
  });

  it("is known as a headset by its name or its rate", () => {
    expect(isHeadset("AirPods Pro")).toBe(true);
    expect(isHeadset("Microphone", 16000)).toBe(true);
    expect(isHeadset("iPhone-mikrofon", 48000)).toBe(false);
  });
});

/** A queue that behaves as the server's: played items cannot be removed, a step plays after a
 *  second unless it is stopped first. */
function fakeQueue(names: string[], at: number | null) {
  let n = 0;
  const item = (name: string) =>
    ({ queue_item_id: `i${n++}`, name }) as unknown as QueueItem;
  const items = names.map(item);
  let index = at;
  let elapsed = 0;
  let step: ReturnType<typeof setTimeout> | undefined;
  const queue = () =>
    ({
      queue_id: "a",
      items: items.length,
      current_index: index,
      current_item: index === null ? null : items[index],
    }) as unknown as PlayerQueue;
  const sync = () => (api.queues.a = queue());
  sync();
  vi.spyOn(api, "sendCommand").mockImplementation((async (
    command: string,
    args: Record<string, number & string>,
  ) => {
    switch (command) {
      case "player_queues/get":
        return queue();
      case "player_queues/items":
        return items.slice(args.offset, args.offset + args.limit);
      case "player_queues/clear":
        items.length = 0;
        index = null;
        break;
      case "player_queues/next":
      case "player_queues/previous":
        if (command.endsWith("next")) index = index! + 1;
        else if (elapsed < 5) index = Math.max(0, index! - 1);
        elapsed = 0;
        clearTimeout(step);
        step = setTimeout(() => {
          events.push(`plays ${items[index!].name}`);
          setState(PlaybackState.PLAYING);
        }, 1000);
        break;
      case "player_queues/delete_item": {
        const i = items.findIndex(
          (x) => x.queue_item_id === args.item_id_or_index,
        );
        if (i <= index!) throw new Error("locked");
        items.splice(i, 1);
      }
    }
    sync();
  }) as never);
  vi.mocked(api.queueCommandStop).mockImplementation(async () => {
    clearTimeout(step);
    events.push("stop");
    setState(PlaybackState.IDLE);
  });
  return {
    names: () => items.map((i) => i.name),
    current: () => (index === null ? null : items[index].name),
    play(name: string) {
      index = index === null ? 0 : index + 1;
      items.splice(index, 0, item(name));
      elapsed = 15;
      sync();
    },
  };
}
const SWEEP = "room-sweep-48k-26s.wav";
const SILENT = "room-silence-20s.wav";

describe("the speaker's queue", () => {
  afterEach(() => delete api.queues.a);

  it("stands where it did, without the test files and without a sound", async () => {
    const q = fakeQueue(["one", "two", "three"], 1);
    const place = await rememberQueue("a");
    for (const name of [SILENT, SWEEP, SWEEP]) q.play(name);
    await tidyQueue("a", place);
    await vi.advanceTimersByTimeAsync(3000);
    expect(q.names()).toEqual(["one", "two", "three"]);
    expect(q.current()).toBe("two");
    expect(events).toEqual(["stop"]);
  });

  it("starts with the music when nothing had been played", async () => {
    const q = fakeQueue(["one", "two"], null);
    const place = await rememberQueue("a");
    q.play(SWEEP);
    await tidyQueue("a", place);
    await vi.advanceTimersByTimeAsync(3000);
    expect(q.current()).toBe("one");
    expect(events).toEqual(["stop"]);
  });

  it("is empty again when it was", async () => {
    const q = fakeQueue([], null);
    const place = await rememberQueue("a");
    expect(place).toBeNull();
    q.play(SWEEP);
    await tidyQueue("a", place);
    expect(q.names()).toEqual([]);
  });

  it("is cleaned of what a measurement that was cut off left", async () => {
    const q = fakeQueue(["one", SWEEP, "two"], 1);
    const place = await rememberQueue("a");
    q.play(SWEEP);
    await tidyQueue("a", place);
    expect(q.names()).toEqual(["one", "two"]);
  });

  it("is left alone when the user has gone on", async () => {
    const q = fakeQueue(["one"], 0);
    const place = await rememberQueue("a");
    q.play(SWEEP);
    q.play("new");
    await tidyQueue("a", place);
    expect(q.names()).toEqual(["one", SWEEP, "new"]);
    expect(events).toEqual([]);
  });
});

describe("a speaker that starts late", () => {
  const a = (problem: "no_signal" | "clipped" | null, delayS: number) => ({
    problem,
    delayS,
  });
  it("gets the long recording before anyone is told to turn it up", () => {
    expect(worthLonger(a("no_signal", 0), 13_000)).toBe(true);
    expect(worthLonger(a("no_signal", 0), null)).toBe(true);
    expect(worthLonger(a("no_signal", 2), 500)).toBe(false);
    expect(worthLonger(a("clipped", 8), 9000)).toBe(false);
    expect(worthLonger(a(null, 8), 500)).toBe(true);
    expect(worthLonger(a(null, 2), 500)).toBe(false);
  });
});

describe("measuring", () => {
  let flow: ReturnType<typeof useMeasureFlow>;
  let results: Measured[];
  let unmount: () => void;
  let failRecording: () => void;
  let startsAfter = 0;
  const checking = ref(false);
  const mic = () => ({
    sampleRate: 48000,
    label: "Phone",
    level: () => ({ rms: -70, peak: -60 }),
    record: () =>
      new Promise<Float32Array>(
        (_, reject) => (failRecording = () => reject(new Error("gone"))),
      ),
    cancel: () => failRecording?.(),
    close: vi.fn(async () => failRecording?.()),
  });
  beforeEach(async () => {
    startsAfter = 0;
    checking.value = false;
    results = [];
    fakeQueue(["one"], 0);
    vi.spyOn(api, "playMedia").mockImplementation(async () => {
      events.push("play");
      api.queues.a = {
        ...api.queues.a,
        current_item: { name: SWEEP } as unknown as QueueItem,
      };
      setTimeout(() => {
        events.push("sounds");
        setState(PlaybackState.PLAYING);
      }, startsAfter);
    });
    const view = mount(
      defineComponent(() => {
        flow = useMeasureFlow(ref("a"), checking, ref({}), (r) =>
          results.push(r),
        );
        return () => h("div");
      }),
    );
    unmount = () => view.unmount();
    await flow.open();
    flow.mic = reactive(mic()) as never;
    flow.begin();
  });
  afterEach(() => {
    unmount();
    delete api.queues.a;
  });
  const sweeping = async () => {
    void flow.measureNext();
    await vi.advanceTimersByTimeAsync(1500);
  };
  const last = () => events.filter((e) => e !== "save").at(-1);

  it("stops at once, keeps the places, and says nothing is wrong", async () => {
    flow.done = [{ spot: 0 }] as never;
    await sweeping();
    expect(flow.stoppable).toBe(true);
    flow.stop();
    await vi.advanceTimersByTimeAsync(500);
    expect(last()).toBe("stop");
    expect(flow.busy).toBe(false);
    expect(flow.trouble).toBe("");
    expect(flow.done).toHaveLength(1);
    // still the bare speaker, for the next place
    expect(dsp.a).not.toEqual(tone(3));
  });

  it("ends when the microphone stops, with everything put back", async () => {
    await sweeping();
    failRecording();
    await vi.advanceTimersByTimeAsync(3000);
    expect(flow.busy).toBe(false);
    expect(flow.trouble).toContain("gone");
    expect(dsp.a).toEqual(tone(3));
    expect(last()).toBe("stop");
  });

  it.each([false, true])(
    "is silent after the page is left (with the correction on: %s)",
    async (withEq) => {
      checking.value = withEq;
      dsp.a = withEq ? tone(3) : { ...tone(3), filters: [] };
      await sweeping();
      unmount();
      await vi.advanceTimersByTimeAsync(20_000);
      expect(last()).toBe("stop");
      expect(api.players.a.playback_state).toBe(PlaybackState.IDLE);
    },
  );

  it("also stops a speaker that only starts after the page is left", async () => {
    startsAfter = 6000;
    await sweeping();
    unmount();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(events).toContain("sounds");
    expect(last()).toBe("stop");
    expect(dsp.a).toEqual(tone(3));
  });

  it("puts back a DSP that was only switched off after the dialog was closed", async () => {
    let answer!: () => void;
    save.mockImplementationOnce(async (id: string, c: DSPConfig) => {
      await new Promise<void>((r) => (answer = r));
      return (dsp[id] = copy(c));
    });
    void flow.measureNext();
    await vi.advanceTimersByTimeAsync(200);
    void flow.close();
    await vi.advanceTimersByTimeAsync(200);
    answer();
    await vi.advanceTimersByTimeAsync(2000);
    expect(dsp.a).toEqual(tone(3));
    expect(hasPendingDsp()).toBe(false);
    expect(events).not.toContain("play");
  });

  it("sends everything at once when the tab closes", async () => {
    await sweeping();
    events = [];
    window.dispatchEvent(new Event("pagehide"));
    expect(events).toContain("stop");
    expect(events).toContain("save");
    expect(hasPendingDsp()).toBe(true);
  });

  it("does not measure on when the DSP was changed from elsewhere", async () => {
    await sweeping();
    flow.stop();
    await vi.advanceTimersByTimeAsync(500);
    dsp.a = tone(-9);
    await sweeping();
    expect(flow.trouble).not.toBe("");
    expect(dsp.a).toEqual(tone(-9));
  });

  it("saves once, whatever is tapped meanwhile, and turns the microphone off", async () => {
    const level = RESPONSE_FREQS.map(() => 0);
    const place = (spot: number) => ({
      spot,
      volume: 30,
      response: level,
      clear: level.map(() => 40),
    });
    flow.done = [0, 1, 2].map(place) as never;
    const close = (flow.mic as unknown as { close: unknown }).close;
    void flow.finish(true);
    void flow.finish(true);
    flow.dropOdd();
    await vi.advanceTimersByTimeAsync(2000);
    await flushPromises();
    expect(results).toHaveLength(1);
    expect(results[0].measurement.positions).toBe(3);
    expect(close).toHaveBeenCalled();
    // more places can still be added to it
    expect(flow.done).toHaveLength(3);
  });

  it("closes a microphone that is allowed after the dialog was closed", async () => {
    let allow!: (m: unknown) => void;
    const late = mic();
    const recorder = await import("./recorder");
    vi.spyOn(recorder, "openMic").mockReturnValue(
      new Promise((r) => (allow = r)) as never,
    );
    void flow.startMic();
    await flushPromises();
    await flow.close();
    allow(late);
    await flushPromises();
    expect(late.close).toHaveBeenCalled();
    expect(flow.mic).toBeNull();
  });
});
