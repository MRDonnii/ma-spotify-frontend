// A whole session with a speaker, an account and a microphone that only exist in memory: the
// EQ is off from the first measurement to the choice, and comes back however it ends.
// Claude AI, 2026-12-20.
import { api } from "@/plugins/api";
import {
  DSPFilterType,
  PlaybackState,
  type DSPConfig,
  type User,
} from "@/plugins/api/interfaces";
import { store } from "@/plugins/store";
import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent, h, ref } from "vue";
import { player } from "../../../tests/fixtures/player";
import { user } from "../../../tests/fixtures/user";
import { hasEq } from "../hasEq";
import { RESPONSE_FREQS } from "../measure/analysis";
import { autoFit, measuredEq } from "../measure/autofit";
import { hasPendingDsp, measurePosition } from "../measure/session";
import { useMeasureFlow, type MeasureFlow } from "../measure/useMeasureFlow";
import { useRoomPage } from "../rooms/useRoomPage";
import { adoptTry } from "./adoptTry";
import { readMoves } from "./tries";
import { useMoves, type MovesFlow } from "./useMoves";
import { leaveRoom, MOVES_PREFERENCE_KEY } from "./useMoveStore";

vi.mock("../measure/recorder", async (original) => ({
  ...(await original<typeof import("../measure/recorder")>()),
  micAvailable: () => true,
  listMics: async () => [],
  openMic: async () => ({
    sampleRate: 48000,
    label: "Phone",
    level: () => ({ rms: -60, peak: -50 }),
    record: async () => new Float32Array(),
    close: async () => undefined,
  }),
}));
vi.mock("../measure/session", async (original) => ({
  ...(await original<typeof import("../measure/session")>()),
  measurePosition: vi.fn(),
}));

const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const EQ: DSPConfig = {
  enabled: true,
  input_gain: 0,
  output_gain: 0,
  filters: [
    {
      type: DSPFilterType.PARAMETRIC_EQ,
      enabled: true,
      preamp: -3,
      bands: [],
    } as unknown as DSPConfig["filters"][number],
    {
      type: DSPFilterType.TONE_CONTROL,
      enabled: true,
      bass_level: 4,
      mid_level: 0,
      treble_level: 0,
    },
  ],
};
let held: DSPConfig;
let server: User;
let flow: MeasureFlow;
let moves: MovesFlow;
let page: ReturnType<typeof useRoomPage>;
let unmount: () => void;

/** what the microphone hears: a hole this deep at 90 Hz */
const hear = (dip: number) =>
  vi.mocked(measurePosition).mockResolvedValue({
    response: RESPONSE_FREQS.map(
      (f) => -dip * Math.exp(-((Math.log2(f / 90) / 0.2) ** 2)),
    ),
    clear: RESPONSE_FREQS.map(() => 40),
    snrDb: 50,
    delayS: 1,
    check: { peakDb: -12, clipped: false },
    problem: null,
    earlySound: false,
  });
async function round(dip: number, note = "") {
  hear(dip);
  moves.note = note;
  moves.measure();
  await flushPromises();
  // the setup comes first, but only once
  if (moves.preparing) flow.begin();
  expect(flow.step).toBe("measure");
  await flow.measureNext();
  await flushPromises();
}
const onServer = () => readMoves(server.preferences![MOVES_PREFERENCE_KEY]).a;

beforeEach(async () => {
  localStorage.clear();
  held = copy(EQ);
  server = user({ preferences: {} });
  store.currentUser = copy(server);
  api.players.a = player({
    player_id: "a",
    name: "Room",
    available: true,
    playback_state: PlaybackState.IDLE,
  });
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
  vi.spyOn(api, "getPlayerConfigValue").mockResolvedValue("auto");
  const wrapper = mount(
    defineComponent({
      setup() {
        page = useRoomPage(ref("a"));
        const id = ref("a");
        const mics = ref({});
        const inner = ref(
          useMeasureFlow(
            id,
            ref(false),
            mics,
            (done) => moves.add(done),
            ref(true),
          ),
        );
        flow = inner.value;
        moves = useMoves(id, mics, inner);
        return () => h("div");
      },
    }),
  );
  unmount = () => wrapper.unmount();
  await flow.open();
  moves.open();
  flow.positions = 1;
  await flow.startMic();
  await flushPromises();
});
afterEach(async () => {
  unmount();
  await flushPromises();
  vi.restoreAllMocks();
  store.currentUser = undefined;
  delete api.players.a;
});

describe("a speaker tried in several places", () => {
  it("has its EQ off from the first measurement until one is chosen", async () => {
    const puts = vi.mocked(api.saveDSPConfig);
    await round(14);
    expect(hasEq(held)).toBe(false);
    expect(flow.held).toBe(true);
    await round(2, "20 cm");
    await round(8);
    // switched off once, never on in between
    expect(puts).toHaveBeenCalledTimes(1);
    expect(hasPendingDsp()).toBe(true);
    expect(onServer().tries.map((t) => t.note)).toEqual([
      "Where it stood",
      "20 cm",
      "",
    ]);
    expect(moves.comparison).toMatchObject({
      verdict: "better",
      best: { n: 2 },
    });

    await moves.choose(moves.comparison!.best);
    expect(held).toEqual(EQ);
    expect(hasPendingDsp()).toBe(false);
  });

  it("gives the EQ back when it is closed, when a measurement fails and when the page goes", async () => {
    await round(14);
    await flow.close();
    expect(held).toEqual(EQ);

    await flow.startMic();
    await round(14);
    expect(hasEq(held)).toBe(false);
    vi.mocked(measurePosition).mockRejectedValue(new Error("gone"));
    await moves.measure();
    await flow.measureNext();
    expect(held).toEqual(EQ);

    await round(14);
    expect(hasEq(held)).toBe(false);
    window.dispatchEvent(new Event("pagehide"));
    await flushPromises();
    expect(held).toEqual(EQ);
    expect(flow.held).toBe(false);
  });

  it("makes a fresh version from the chosen try and sets the older ones apart", async () => {
    await page.use({ ...page.model.value, preamp: -2 });
    const first = page.activeVersion.value!;
    await round(14);
    await round(2, "20 cm");
    await moves.choose(moves.tries[1]);
    const { chosen } = moves;
    expect(chosen!.setApart).toBe(true);
    const fit = autoFit(chosen!.measurement.db, { kind: "house", maxHz: 1000 });
    expect(await adoptTry(page, "a", measuredEq(fit, "a"), chosen!)).toBe(true);

    const { versions, measurements } = page.room.value;
    expect(versions).toHaveLength(2);
    expect(versions[0]).toMatchObject({
      id: first.id,
      date: first.date,
      chain: first.chain,
      model: { preamp: -2 },
      archived: true,
    });
    expect(page.activeVersion.value!.id).toBe(versions[1].id);
    expect(versions[1]).toMatchObject({
      measurementId: measurements[0].id,
      chain: { before: [], after: [] },
      model: { room: "a" },
    });
    expect(versions[1].archived).toBeUndefined();
    expect(measurements).toHaveLength(1);
    expect(measurements[0].name).toBe("20 cm");
    // the tone of the old setup is not in it
    expect(
      held.filters.some(
        (f) => f.type === DSPFilterType.TONE_CONTROL && f.enabled,
      ),
    ).toBe(false);
    // and the tries are still there
    expect(onServer().tries).toHaveLength(2);
  });

  it("sets apart what fits another place, and not what fits this one", async () => {
    await page.use({ ...page.model.value, preamp: -2 });
    const use = async () => {
      const { chosen } = moves;
      const fit = autoFit(chosen!.measurement.db, {
        kind: "house",
        maxHz: 1000,
      });
      await adoptTry(page, "a", measuredEq(fit, "a"), chosen!);
      return page.activeVersion.value!.id;
    };
    const live = () =>
      page.room.value.versions.filter((v) => !v.archived).map((v) => v.id);
    await round(14);
    await round(2);
    await moves.choose(moves.tries[1]);
    const second = await use();
    // another visit, and an EQ from the same place once more
    await flow.close();
    moves.open();
    await moves.choose(moves.tries[1]);
    expect(moves.chosen!.setApart).toBe(false);
    const third = await use();
    expect(live()).toEqual([second, third]);
    // back to where it stood first
    await moves.choose(moves.tries[0]);
    expect(moves.chosen!.setApart).toBe(true);
    const fourth = await use();
    expect(live()).toEqual([fourth]);
  });

  it("gives the EQ to no other speaker when the page goes on to one", async () => {
    await round(14);
    await moves.choose(moves.tries[0]);
    const use = vi.fn(async () => true);
    const elsewhere = {
      ...page,
      keepMeasurement: async () => true,
      use,
    };
    expect(
      await adoptTry(elsewhere, "a", page.model.value, moves.chosen!),
    ).toBe(false);
    expect(use).not.toHaveBeenCalled();
  });

  it("opens the setup again until something was measured with it", async () => {
    await moves.measure();
    flow.begin();
    await flushPromises();
    await flow.back();
    moves.measure();
    expect(moves.preparing).toBe(true);
    flow.begin();
    await flushPromises();
    await flow.measureNext();
    moves.measure();
    expect(flow.step).toBe("measure");
  });

  it("chooses nothing in a visit that is over", async () => {
    await round(14);
    const choosing = moves.choose(moves.tries[0]);
    moves.open();
    await choosing;
    expect(moves.chosen).toBeNull();
    expect(moves.opening).toBe(false);
    expect(held).toEqual(EQ);
  });

  it("does not mix positions from a round that was given up", async () => {
    flow.positions = 3;
    hear(14);
    await moves.measure();
    await flow.measureNext();
    await flow.back();
    expect(held).toEqual(EQ);
    await moves.measure();
    expect(flow.done).toHaveLength(0);
  });

  it("keeps a try that could not be saved, and saves it along with the next", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.mocked(api.updateUser).mockRejectedValueOnce(new Error("away"));
    await round(14);
    expect(moves.tries).toHaveLength(1);
    await round(2);
    expect(moves.tries).toHaveLength(2);
    expect(onServer().tries).toHaveLength(2);
  });

  it("is over when the speaker goes to another room", async () => {
    await round(14);
    await leaveRoom("a");
    expect(moves.moves.elsewhere).toBe(true);
    await moves.startOver();
    expect(moves.tries).toEqual([]);
    expect(onServer()).toBeUndefined();
  });
});
