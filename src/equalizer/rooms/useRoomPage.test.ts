// The whole way through one room: a version made by hand, a fresh one from a measurement, and
// back again, against a speaker and an account that only exist in memory. Claude AI, 2026-12-20.
import { api } from "@/plugins/api";
import {
  DSPFilterType,
  PlaybackState,
  type DSPConfig,
  type DSPFilter,
  type DSPIRMetadata,
  type ParametricEQFilter,
  type User,
} from "@/plugins/api/interfaces";
import { store } from "@/plugins/store";
import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { defineComponent, h, ref } from "vue";
import { player } from "../../../tests/fixtures/player";
import { user } from "../../../tests/fixtures/user";
import { RESPONSE_FREQS } from "../measure/analysis";
import { autoFit, measuredEq } from "../measure/autofit";
import { applyEq } from "../applyEq";
import { emptyModel, newBand, type EqModel } from "../model";
import { withTaste } from "../taste/layer";
import { useRoomPage } from "./useRoomPage";

const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
let held: DSPConfig;
let irs: DSPIRMetadata[];
let server: User;
let page: ReturnType<typeof useRoomPage>;
let unmount: () => void;
const peq = () =>
  held.filters.find(
    (f) => f.type === DSPFilterType.PARAMETRIC_EQ && f.enabled,
  ) as ParametricEQFilter;

function openPage(playerId: string) {
  const wrapper = mount(
    defineComponent({
      setup() {
        page = useRoomPage(ref(playerId));
        return () => h("div");
      },
    }),
  );
  unmount = () => wrapper.unmount();
}

beforeEach(async () => {
  held = {
    enabled: true,
    input_gain: 0,
    output_gain: 0,
    filters: [
      { type: DSPFilterType.SAFETY_LIMITER, enabled: true, ceiling: -1 },
    ],
  };
  server = user({ preferences: {} });
  store.currentUser = copy(server);
  api.players.a = player({
    player_id: "a",
    name: "Room",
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
  irs = [];
  vi.spyOn(api, "getDSPIRs").mockImplementation(async () => copy(irs));
  vi.spyOn(api, "getDSPPresets").mockResolvedValue([]);
  openPage("a");
  await flushPromises();
});
afterEach(() => {
  unmount();
  vi.restoreAllMocks();
  delete api.players.a;
  store.currentUser = undefined;
});

const byHand: EqModel = {
  ...emptyModel(),
  loudness: 3,
  preamp: -9,
  bands: [
    { ...newBand(70, "LSC"), gain: 5 },
    { ...newBand(3000), gain: 2 },
  ],
};

it("keeps every version exact, and starts a measured one from nothing", async () => {
  expect(page.active.value?.kind).toBe("flat");
  expect(await page.use(byHand)).toBe(true);
  expect(page.activeVersion.value?.n).toBe(1);
  await page.setTone(4, 2);
  // the tone belongs to version 1: no new version, and it is on the speaker
  expect(page.room.value.versions).toHaveLength(1);
  expect(page.activeVersion.value?.tone).toEqual({ bass: 4, treble: 2 });
  const first = copy(held);
  expect(peq().bands.length).toBe(6);

  const measurement = {
    id: "m",
    date: new Date().toISOString(),
    positions: 3,
    db: RESPONSE_FREQS.map((f) => (Math.abs(Math.log2(f / 120)) < 0.2 ? 8 : 0)),
    device: "Phone",
    calibrated: false,
  };
  await page.keepMeasurement(measurement, held);
  const model = measuredEq(
    autoFit(measurement.db, { kind: "flat", maxHz: 300 }),
    "a",
  );
  expect(await page.use(model, "m")).toBe(true);
  const second = page.activeVersion.value!;
  expect(second.n).toBe(2);
  expect(second.tone).toBeUndefined();
  expect(second.chain).toEqual({ before: [], after: [] });
  expect(peq().bands).toHaveLength(model.bands.length);
  expect(peq().bands.some((b) => b.type === "low_shelf")).toBe(false);
  expect(peq().bands.some((b) => b.frequency > 300)).toBe(false);
  expect(held.filters.at(-1)).toMatchObject({
    type: DSPFilterType.SAFETY_LIMITER,
    enabled: true,
  });

  const entry = (n: number) =>
    page.entries.value.find((e) => e.version?.n === n)!;
  expect(await page.switchBack(entry(1))).toBe(true);
  expect(held).toEqual(first);
  expect(page.activeVersion.value?.tone).toEqual({ bass: 4, treble: 2 });
  await page.switchToStart();
  expect(page.active.value?.kind).toBe("before");
  expect(peq()).toBeUndefined();
});

it("takes a taste on a version and off again, and into no new measurement", async () => {
  const taste = { bass: 3, treble: -2, warmth: 1 };
  await page.use(byHand);
  await page.setTone(2, 0);
  const plain = copy(held);
  expect(await page.setTaste(taste)).toBe(true);
  expect(page.room.value.versions).toHaveLength(1);
  expect(page.activeVersion.value?.taste).toEqual(taste);
  expect(page.differs.value).toBe(false);
  expect(peq().bands.length).toBeGreaterThan(6);
  await page.setTaste(undefined);
  expect(held).toEqual(plain);
  expect(page.activeVersion.value?.taste).toBeUndefined();

  await page.setTaste(taste);
  const measurement = {
    id: "m",
    date: new Date().toISOString(),
    positions: 3,
    db: RESPONSE_FREQS.map((f) => (Math.abs(Math.log2(f / 120)) < 0.2 ? 8 : 0)),
    device: "Phone",
    calibrated: false,
  };
  await page.keepMeasurement(measurement, held);
  const model = measuredEq(autoFit(measurement.db, { kind: "house" }), "a");
  await page.use(model, "m");
  expect(page.activeVersion.value?.taste).toBeUndefined();
  // unless it was chosen as the target: then it is a layer that comes off again
  const bare = copy(held);
  await page.use(withTaste(model, taste, 20), "m");
  expect(page.activeVersion.value?.n).toBe(3);
  expect(page.activeVersion.value?.taste).toMatchObject(taste);
  await page.setTaste(undefined);
  expect(held).toEqual(bare);
});

it("keeps an EQ changed by hand before a measured one takes its place", async () => {
  await page.use(byHand);
  const filter = held.filters.find(
    (f) => f.type === DSPFilterType.PARAMETRIC_EQ,
  ) as ParametricEQFilter;
  filter.bands[0].gain = 7;
  await page.read();
  expect(page.active.value?.kind).toBe("changed");
  await page.use({ ...emptyModel(), bands: [{ ...newBand(50), gain: -4 }] });
  expect(page.room.value.versions.map((v) => v.n)).toEqual([1, 2, 3]);
  expect(page.room.value.versions[1].model.bands[0].gain).toBe(7);
});

it("sets the versions apart after a move and plays no correction", async () => {
  await page.use(byHand);
  await page.moved();
  expect(page.entries.value.every((e) => e.archived)).toBe(true);
  expect(page.active.value?.kind).not.toBe("version");
  expect(peq()?.bands ?? []).toHaveLength(0);
});

const bass = (gain: number): EqModel => ({
  ...emptyModel(),
  bands: [{ ...newBand(80), gain }],
});
const entryOf = (n: number) =>
  page.entries.value.find((e) => e.version?.n === n)!;
const gains = () =>
  page.room.value.versions.map((v) => v.model.bands[0]?.gain ?? null);

it("keeps an EQ changed by hand before another version, the start or a move takes its place", async () => {
  const byHandNow = async (gain: number) => {
    peq().bands[0].gain = gain;
    await page.read();
    expect(page.active.value?.kind).toBe("changed");
  };
  await page.use(bass(6));
  await byHandNow(-7);
  expect(await page.switchBack(entryOf(1))).toBe(true);
  expect(peq().bands[0].gain).toBe(6);
  expect(gains()).toEqual([6, -7]);
  // switching between what is saved adds nothing
  await page.switchBack(entryOf(2));
  expect(peq().bands[0].gain).toBe(-7);
  await page.switchBack(entryOf(1));
  expect(gains()).toEqual([6, -7]);

  await byHandNow(-8);
  await page.switchToStart();
  expect(gains()).toEqual([6, -7, -8]);

  await page.switchBack(entryOf(1));
  await byHandNow(-9);
  await page.moved();
  expect(gains()).toEqual([6, -7, -8, -9]);
});

it("keeps an EQ that is switched off, and one that plays as an impulse response", async () => {
  await page.use(bass(6));
  peq().bands[0].gain = -7;
  held.enabled = false;
  await page.read();
  await page.switchBack(entryOf(1));
  expect(gains()).toEqual([6, -7]);

  // a GraphicEQ from the general page
  irs = [
    { ir_id: "ir1", name: "Equalizer: Graphic #0123abcd" } as DSPIRMetadata,
  ];
  const response = {
    type: DSPFilterType.CONVOLUTION,
    enabled: true,
    ir_id: "ir1",
    gain: -3,
  } as DSPFilter;
  held.filters = [
    response,
    ...held.filters.filter((f) => f.type !== DSPFilterType.PARAMETRIC_EQ),
  ];
  await page.read();
  await page.switchBack(entryOf(1));
  expect(held.filters).not.toContainEqual(response);
  expect(page.room.value.versions).toHaveLength(3);
  await page.switchBack(entryOf(3));
  expect(held.filters.filter((f) => f.enabled)).toContainEqual(response);
  expect(page.activeVersion.value?.n).toBe(3);
  expect(page.differs.value).toBe(false);
  await page.switchBack(entryOf(1));
  expect(page.room.value.versions).toHaveLength(3);
});

it("does not push the version out that it switches to when the list is full", async () => {
  for (let n = 1; n <= 8; n++) await page.use(bass(n));
  expect(page.entries.value).toHaveLength(8);
  peq().bands[0].gain = -7;
  await page.read();
  expect(await page.switchBack(entryOf(1))).toBe(true);
  expect(page.activeVersion.value?.n).toBe(1);
  expect(gains()).toContain(-7);
});

it("changes nothing on the speaker when what it plays cannot be kept", async () => {
  await page.use(bass(6));
  peq().bands[0].gain = -7;
  await page.read();
  vi.useFakeTimers();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.spyOn(api, "updateUser").mockRejectedValue(new Error("away"));
  const switching = page.switchBack(entryOf(1));
  await vi.advanceTimersByTimeAsync(10_000);
  vi.useRealTimers();
  expect(await switching).toBe(false);
  expect(peq().bands[0].gain).toBe(-7);
});

it("says so when the sound is on but the version was not saved, and saves it on a second try", async () => {
  await page.use(bass(6));
  vi.useFakeTimers();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  const save = vi.mocked(api.updateUser).getMockImplementation()!;
  vi.mocked(api.updateUser).mockRejectedValue(new Error("away"));
  const using = page.use(bass(4));
  await vi.advanceTimersByTimeAsync(10_000);
  vi.useRealTimers();
  expect(await using).toBe(false);
  expect(peq().bands[0].gain).toBe(4);
  expect(page.active.value?.kind).toBe("changed");
  vi.mocked(api.updateUser).mockImplementation(save);
  expect(await page.use(bass(4))).toBe(true);
  // once, not also as something changed by hand
  expect(gains()).toEqual([6, 4]);
});

it("never deletes an impulse response", async () => {
  irs = [
    { ir_id: "wav1", name: "Equalizer-FIR: speaker.wav" } as DSPIRMetadata,
    { ir_id: "ir1", name: "Equalizer: Other #0123abcd" } as DSPIRMetadata,
  ];
  const remove = vi.spyOn(api, "removeDSPIR").mockResolvedValue();
  await applyEq(bass(2), "General", ["a"]);
  await page.use(bass(3));
  expect(remove).not.toHaveBeenCalled();
});

it("brings along what was saved under the speaker's former id", async () => {
  await page.use({ ...bass(6), room: "a" });
  unmount();
  api.players.b = player({ player_id: "b", name: "Room", legacy_ids: ["a"] });
  delete api.players.a;
  openPage("b");
  await vi.waitFor(() => expect(page.activeVersion.value?.n).toBe(1));
  expect(page.activeVersion.value?.model.room).toBe("b");
  expect(Object.keys(page.rooms.state.value.rooms)).toEqual(["b"]);
  expect(await page.switchToStart()).toBe(true);
  expect(await page.switchBack(entryOf(1))).toBe(true);
  delete api.players.b;
});

it("preserves unsaved EQ band edits when Bass/Treble or My taste is saved", async () => {
  await page.use(bass(3));
  page.model.value = {
    ...page.model.value,
    bands: [{ ...page.model.value.bands[0], gain: -6 }],
  };
  expect(page.edited.value).toBe(true);
  await page.setTone(4, -2);
  expect(page.model.value.bands[0].gain).toBe(-6);
  expect(page.model.value.tone).toMatchObject({ bass: 4, treble: -2 });
  expect(page.edited.value).toBe(true);
  expect(page.differs.value).toBe(true);
});
