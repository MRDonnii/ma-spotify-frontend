import { api, ConnectionState } from "@/plugins/api";
import {
  DSPFilterType,
  PlaybackState,
  PlayerType,
  type DSPConfig,
  type DSPConfigPreset,
  type User,
} from "@/plugins/api/interfaces";
import { authManager } from "@/plugins/auth";
import { store } from "@/plugins/store";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { player } from "../../../tests/fixtures/player";
import { user } from "../../../tests/fixtures/user";
import { applyEq } from "../applyEq";
import { hasEq } from "../hasEq";
import { toParametricEq } from "../maDsp";
import { emptyModel, newBand } from "../model";
import { keepBefore, putOn, readRoomDsp } from "../rooms/applyRoom";
import { NO_CHAIN } from "../rooms/chain";
import { emptyRoom } from "../rooms/roomData";
import {
  keepPresets,
  liftLimit,
  makePresets,
  readLimits,
  roomLimit,
  setRoomLimit,
  switchByHand,
  switchEvening,
} from "./control";
import { nextStep, look, SETTLE_MS, LEASE_MS, type Claim } from "./election";
import { automationYaml } from "./homeassistant";
import {
  DEFAULT_SOUND,
  isEvening,
  mapNormal,
  normalForPreset,
  soundOf,
  withEvening,
  withoutEvening,
  type EveningSound,
} from "./layer";
import { noteChange, runPlan } from "./runner";
import {
  due,
  EVERY_DAY,
  lastChange,
  nextChange,
  planFor,
  type Plan,
} from "./schedule";
import { readState } from "./state";
import { eveningState, EVENING_PREFERENCE_KEY } from "./store";

const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const eq = toParametricEq({
  enabled: true,
  preamp: -3,
  bands: [{ ...newBand(60), gain: -4 }],
});
const dsp = (part: Partial<DSPConfig> = {}): DSPConfig => ({
  enabled: true,
  input_gain: -1,
  output_gain: -2.5,
  filters: [
    eq,
    { type: DSPFilterType.GAIN, enabled: false, gain: 3 },
    { type: DSPFilterType.SAFETY_LIMITER, enabled: true, ceiling: -1 },
  ],
  preset_id: null,
  ...part,
});

describe("evening mode on a speaker's DSP", () => {
  it("comes off again without a trace", () => {
    for (const config of [dsp(), dsp({ filters: [] })]) {
      const on = withEvening(config, DEFAULT_SOUND);
      expect(isEvening(on)).toBe(true);
      // through the server and back
      expect(withoutEvening(copy(on))).toEqual(config);
      expect(isEvening(config)).toBe(false);
    }
  });

  it("gives a DSP that was off back as it was, gains and switches included", () => {
    const off = dsp({ enabled: false });
    const on = withEvening(off, DEFAULT_SOUND);
    expect(on.enabled).toBe(true);
    expect(on.input_gain).toBe(0);
    expect(
      on.filters
        .filter((f) => f.type !== DSPFilterType.SAFETY_LIMITER)
        .slice(0, 2)
        .every((f) => !f.enabled),
    ).toBe(true);
    expect(
      on.filters.some(
        (f) => f.type === DSPFilterType.SAFETY_LIMITER && f.enabled,
      ),
    ).toBe(true);
    expect(withoutEvening(copy(on))).toEqual(off);
    const nothing = dsp({ enabled: false, filters: [] });
    expect(withoutEvening(withEvening(nothing, DEFAULT_SOUND))).toEqual(
      nothing,
    );
  });

  it("is put on once only, and changes its sound in place", () => {
    const strong: EveningSound = {
      strength: "strong",
      bass: -13.5,
      treble: -3,
      compressor: false,
      maxVolume: null,
    };
    const twice = withEvening(withEvening(dsp(), DEFAULT_SOUND), strong);
    expect(twice).toEqual(withEvening(dsp(), strong));
    expect(soundOf(twice)).toMatchObject({ bass: -13.5, treble: -3 });
    expect(soundOf(withEvening(dsp(), DEFAULT_SOUND))).toEqual(DEFAULT_SOUND);
  });

  it("never plays louder than the normal sound", () => {
    for (const f of withEvening(dsp(), DEFAULT_SOUND).filters.slice(3)) {
      if (f.type === DSPFilterType.PARAMETRIC_EQ)
        expect(f.bands.every((b) => b.gain <= 0)).toBe(true);
      if (f.type === DSPFilterType.COMPRESSOR) expect(f.makeup).toBe(0);
    }
  });

  it("leaves nothing behind when an older app put its EQ in its place", () => {
    const { filters } = withEvening(dsp({ filters: [] }), DEFAULT_SOUND);
    const replaced = dsp({ filters: [eq, ...filters.slice(1)] });
    expect(withoutEvening(replaced)).toEqual(dsp({ filters: [eq] }));
  });

  it("leaves a speaker's own compressor and low shelf alone", () => {
    const own = dsp({
      filters: [
        toParametricEq({
          enabled: true,
          preamp: 0,
          bands: [{ ...newBand(97, "LSC"), gain: -5 }],
        }),
        {
          type: DSPFilterType.COMPRESSOR,
          enabled: true,
          threshold: -20,
          ratio: 2.5,
          attack: 10,
          release: 250,
          knee: 9,
          makeup: 0,
        },
      ],
    });
    expect(isEvening(own)).toBe(false);
    expect(withoutEvening(withEvening(own, DEFAULT_SOUND))).toEqual(own);
  });

  it("stays on top when the normal sound is changed under it", () => {
    const quieter = (c: DSPConfig) => ({ ...c, output_gain: -6 });
    const on = mapNormal(withEvening(dsp(), DEFAULT_SOUND), quieter);
    expect(isEvening(on)).toBe(true);
    expect(withoutEvening(on)).toEqual(quieter(dsp()));
    expect(mapNormal(dsp(), quieter)).toEqual(quieter(dsp()));
  });

  it("makes a preset of a DSP that is off that plays nothing", () => {
    const preset = normalForPreset(dsp({ enabled: false }));
    expect(preset).toMatchObject({ enabled: true, output_gain: 0 });
    expect(hasEq(preset)).toBe(false);
  });
});

// ---------- the plan ----------
const plan = (part: Partial<Plan> = {}): Plan => ({
  id: "p",
  player: null,
  on: true,
  from: "22:00",
  to: "07:00",
  days: EVERY_DAY,
  playing: "switch",
  zone: "Europe/Copenhagen",
  ...part,
});
const at = (iso: string) => Date.parse(iso);

describe("the plan", () => {
  it("runs past midnight and belongs to the day it began", () => {
    // Friday evening only; 2026-01-09 is a Friday
    const friday = plan({ days: [5] });
    expect(nextChange(friday, at("2026-01-09T12:00:00+01:00"))).toEqual({
      at: at("2026-01-09T22:00:00+01:00"),
      evening: true,
    });
    expect(lastChange(friday, at("2026-01-10T03:00:00+01:00"))?.evening).toBe(
      true,
    );
    expect(lastChange(friday, at("2026-01-10T07:00:00+01:00"))).toEqual({
      at: at("2026-01-10T07:00:00+01:00"),
      evening: false,
    });
    expect(nextChange(friday, at("2026-01-10T12:00:00+01:00"))?.at).toBe(
      at("2026-01-16T22:00:00+01:00"),
    );
  });

  it("can begin and end on the same day", () => {
    const nap = plan({ from: "13:00", to: "15:30", days: [6] });
    expect(lastChange(nap, at("2026-01-10T14:00:00+01:00"))?.evening).toBe(
      true,
    );
    expect(nextChange(nap, at("2026-01-10T14:00:00+01:00"))?.at).toBe(
      at("2026-01-10T15:30:00+01:00"),
    );
  });

  it("keeps to the clock on the wall when it is changed", () => {
    // forward in the night to 2026-03-29, back in the night to 2026-10-25
    const spring = lastChange(plan(), at("2026-03-29T12:00:00+02:00"));
    expect(spring?.at).toBe(at("2026-03-29T07:00:00+02:00"));
    const autumn = lastChange(plan(), at("2026-10-25T12:00:00+01:00"));
    expect(autumn?.at).toBe(at("2026-10-25T07:00:00+01:00"));
    // 02:30 does not exist that night in spring, and comes twice in autumn
    const odd = plan({ from: "02:30" });
    expect(nextChange(odd, at("2026-03-29T00:30:00+01:00"))?.at).toBe(
      at("2026-03-29T03:30:00+02:00"),
    );
    expect(nextChange(odd, at("2026-10-25T00:30:00+02:00"))?.at).toBe(
      at("2026-10-25T02:30:00+02:00"),
    );
  });

  it("follows the place it was made in, not the phone's", () => {
    const tokyo = plan({ zone: "Asia/Tokyo" });
    expect(nextChange(tokyo, at("2026-01-09T10:00:00Z"))?.at).toBe(
      at("2026-01-09T22:00:00+09:00"),
    );
  });

  it("does nothing without days, with equal times, or switched off", () => {
    const now = at("2026-01-09T23:00:00+01:00");
    for (const p of [
      plan({ days: [] }),
      plan({ to: "22:00" }),
      plan({ on: false }),
    ])
      expect(lastChange(p, now)).toBeNull();
  });

  it("lets a switch by hand stand until the next change", () => {
    const input = {
      plan: plan(),
      playing: false,
      done: at("2026-01-09T22:00:05+01:00"),
    };
    const byHand = at("2026-01-09T23:10:00+01:00");
    expect(
      due({ ...input, done: byHand, now: at("2026-01-10T01:00:00+01:00") }),
    ).toBeNull();
    expect(
      due({ ...input, done: byHand, now: at("2026-01-10T07:00:01+01:00") }),
    ).toMatchObject({ evening: false });
    // and one that was missed is made late
    expect(
      due({ ...input, done: 0, now: at("2026-01-10T02:00:00+01:00") }),
    ).toMatchObject({ evening: true });
  });

  it("waits for the music when asked to", () => {
    const now = at("2026-01-09T22:30:00+01:00");
    const wait = plan({ playing: "wait" });
    expect(due({ plan: wait, now, done: 0, playing: true })).toBeNull();
    expect(due({ plan: wait, now, done: 0, playing: false })).toBeTruthy();
    expect(due({ plan: plan(), now, done: 0, playing: true })).toBeTruthy();
  });

  it("takes a speaker's own before the one for all, also when it is off", () => {
    const own = plan({ id: "own", player: "a", on: false });
    expect(planFor([plan(), own], "a")?.id).toBe("own");
    expect(planFor([plan(), own], "b")?.id).toBe("p");
    expect(planFor([own], "b")).toBeNull();
  });
});

describe("who makes a change", () => {
  it("is one page, however the writes cross", () => {
    for (let seed = 0; seed < 200; seed++) {
      let rnd = seed + 1;
      const random = () => (rnd = (rnd * 16807) % 2147483647) / 2147483647;
      let server: Claim | undefined;
      const writes: { at: number; claim: Claim }[] = [];
      const pages = Array.from({ length: 4 }, (_, i) => ({
        me: `page${i}`,
        // devices' clocks are minutes apart
        clock: (random() - 0.5) * 600_000,
        next: random() * 3000,
        seen: null as ReturnType<typeof look>,
      }));
      const acted: string[] = [];
      for (let t = 0; t < 40_000; t += 50) {
        for (const w of writes.splice(0)) {
          if (w.at <= t) server = w.claim;
          else writes.push(w);
        }
        for (const p of pages) {
          if (t < p.next || acted.length) continue;
          p.next = t + 1000 + random() * 2000;
          const now = t + p.clock;
          p.seen = look(p.seen, server, now);
          const step = nextStep(p.seen, "stue@1", p.me, now);
          if (step === "claim")
            writes.push({
              at: t + random() * 1500,
              claim: { key: "stue@1", by: p.me },
            });
          if (step === "act") acted.push(p.me);
        }
      }
      expect(acted).toHaveLength(1);
      expect(server?.by).toBe(acted[0]);
    }
  });

  it("passes on when the page that claimed is gone", () => {
    const claim = { key: "a@1", by: "gone" };
    const seen = look(null, claim, 1000);
    expect(nextStep(seen, "a@1", "me", 1000 + SETTLE_MS)).toBe("wait");
    expect(nextStep(seen, "a@1", "me", 1000 + LEASE_MS)).toBe("claim");
    // and an old claim of another change means nothing
    expect(nextStep(seen, "a@2", "me", 1000)).toBe("claim");
  });
});

// ---------- together with the server ----------
describe("evening mode with the server", () => {
  let server: User;
  let held: Record<string, DSPConfig>;
  let presets: DSPConfigPreset[];
  let maxVolume: number | null;
  let minVolume: number;
  const saves = () => vi.mocked(api.saveDSPConfig).mock.calls.length;
  const saved = () => readState(server.preferences![EVENING_PREFERENCE_KEY]);
  const set = (part: object) => {
    server = {
      ...server,
      preferences: { [EVENING_PREFERENCE_KEY]: copy(part) },
    };
    store.currentUser = copy(server);
    eveningState.value = readState(part);
  };

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    server = user({ preferences: {} });
    held = { a: dsp(), b: dsp({ enabled: false }) };
    presets = [];
    maxVolume = 80;
    minVolume = 0;
    for (const id of ["a", "b"])
      api.players[id] = player({
        player_id: id,
        name: id,
        available: true,
        volume_level: 30,
      });
    vi.spyOn(api, "getCurrentUserInfo").mockImplementation(async () =>
      copy(server),
    );
    vi.spyOn(api, "updateUser").mockImplementation(async (_id, updates) => {
      server = { ...server, preferences: copy(updates.preferences!) };
      return copy(server);
    });
    vi.spyOn(api, "getDSPConfig").mockImplementation(async (id) =>
      copy(held[id]),
    );
    vi.spyOn(api, "saveDSPConfig").mockImplementation(
      async (id, c) => (held[id] = copy(c)),
    );
    vi.spyOn(api, "getDSPPresets").mockImplementation(async () =>
      copy(presets),
    );
    vi.spyOn(api, "saveDSPPreset").mockImplementation(async (p) => {
      const next = {
        ...copy(p),
        preset_id: p.preset_id ?? `p${presets.length}`,
      };
      presets = [
        ...presets.filter((x) => x.preset_id !== next.preset_id),
        next,
      ];
      return next;
    });
    vi.spyOn(api, "getPlayerConfigValue").mockImplementation(
      async (_id, key) =>
        key === "max_volume"
          ? maxVolume
          : key === "min_volume"
            ? minVolume
            : null,
    );
    vi.spyOn(api, "savePlayerConfig").mockImplementation(async (_id, v) => {
      maxVolume = v.max_volume as number;
      return {} as never;
    });
    set({});
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
    for (const id of ["a", "b"]) delete api.players[id];
    store.currentUser = undefined;
    localStorage.clear();
  });

  it("switches on and back to exactly what each speaker had", async () => {
    const before = copy(held);
    set({ sound: { ...DEFAULT_SOUND, maxVolume: 40 } });
    await switchByHand(["a", "b"], true);
    expect(isEvening(held.a) && isEvening(held.b)).toBe(true);
    expect(maxVolume).toBe(40);
    // nothing to do, so the music is not interrupted again
    const count = saves();
    await switchEvening("a", true);
    expect(saves()).toBe(count);
    await switchEvening("a", false);
    await switchEvening("b", false);
    expect(held).toEqual(before);
    expect(maxVolume).toBe(80);
    expect(saved().limits).toEqual({});
    expect(saved().done.a).toBeGreaterThan(0);
  });

  it("is no part of a room's EQ: what is put on is heard as it is", async () => {
    vi.spyOn(api, "getDSPIRs").mockResolvedValue([]);
    const before = copy(held.a);
    await switchEvening("a", true);
    expect((await readRoomDsp("a")).config).toEqual(before);
    expect(keepBefore(emptyRoom(), held.a).before?.config).toEqual(before);
    await putOn("a", emptyModel(), NO_CHAIN, "a");
    expect(isEvening(held.a)).toBe(false);
    expect(held.a.filters).toHaveLength(3);

    await switchEvening("b", true);
    await applyEq(emptyModel(), "x", ["b"]);
    expect(isEvening(held.b)).toBe(false);
    expect(withoutEvening(held.b)).toEqual(held.b);
  });

  it("leaves a volume limit that was changed by hand meanwhile", async () => {
    set({ sound: { ...DEFAULT_SOUND, maxVolume: 40 } });
    await switchEvening("a", true);
    maxVolume = 55;
    await liftLimit("a");
    expect(maxVolume).toBe(55);
  });

  it("does not loosen a limit that is stricter already", async () => {
    maxVolume = 30;
    set({ sound: { ...DEFAULT_SOUND, maxVolume: 40 } });
    await switchEvening("a", true);
    expect(maxVolume).toBe(30);
  });

  describe("the room's limit (one rule with evening mode)", () => {
    const evening40 = { sound: { ...DEFAULT_SOUND, maxVolume: 40 } };

    it("is Music Assistant's limit outside the evening", async () => {
      expect(await roomLimit("a")).toBe(80);
      expect(await readLimits("a")).toEqual({ room: 80, evening: null });
      await setRoomLimit("a", 60);
      expect(maxVolume).toBe(60);
      expect(await roomLimit("a")).toBe(60);
      expect(saved().limits).toEqual({});
    });

    it("is the one from before while evening mode has lowered it", async () => {
      set(evening40);
      await switchEvening("a", true);
      expect(maxVolume).toBe(40);
      expect(await readLimits("a")).toEqual({ room: 80, evening: 40 });
      expect(await roomLimit("a")).toBe(80);
    });

    it("keeps the evening's lower limit when the room's is changed in the evening", async () => {
      set(evening40);
      await switchEvening("a", true);
      await setRoomLimit("a", 60);
      expect(maxVolume).toBe(40);
      expect(saved().limits.a).toEqual({ before: 60, set: 40 });
      // below the evening's: the room's applies, and nothing is left to put back
      await setRoomLimit("a", 30);
      expect(maxVolume).toBe(30);
      expect(saved().limits).toEqual({});
      await switchEvening("a", false);
      expect(maxVolume).toBe(30);
    });

    it("puts the changed room limit back when the evening ends", async () => {
      set(evening40);
      await switchEvening("a", true);
      await setRoomLimit("a", 70);
      await switchEvening("a", false);
      expect(maxVolume).toBe(70);
      expect(saved().limits).toEqual({});
      expect(await roomLimit("a")).toBe(70);
    });

    it("lowers to the evening's when the room's is raised above it in the evening", async () => {
      maxVolume = 30;
      set(evening40);
      await switchEvening("a", true);
      // the room's was lower, so evening mode left it alone
      expect(saved().limits).toEqual({});
      await setRoomLimit("a", 90);
      expect(maxVolume).toBe(40);
      expect(saved().limits.a).toEqual({ before: 90, set: 40 });
      await switchEvening("a", false);
      expect(maxVolume).toBe(90);
    });

    it("counts a limit changed by hand as the room's", async () => {
      set(evening40);
      await switchEvening("a", true);
      maxVolume = 55;
      expect(await readLimits("a")).toEqual({ room: 55, evening: null });
      // set again in the evening, the rule holds: the lower of the two
      await setRoomLimit("a", 65);
      expect(maxVolume).toBe(40);
      expect(saved().limits.a).toEqual({ before: 65, set: 40 });
    });

    it("counts no value as no limit", async () => {
      maxVolume = null;
      expect(await roomLimit("a")).toBe(100);
    });

    it("refuses a limit below the speaker's lowest volume", async () => {
      minVolume = 20;
      await expect(setRoomLimit("a", 10)).rejects.toThrow();
      expect(maxVolume).toBe(80);
    });

    it("refuses a speaker without volume control and groups", async () => {
      api.players.a = { ...api.players.a, volume_control: "none" };
      await expect(setRoomLimit("a", 50)).rejects.toThrow();
      api.players.b = { ...api.players.b, type: PlayerType.GROUP };
      await expect(setRoomLimit("b", 50)).rejects.toThrow();
      expect(maxVolume).toBe(80);
    });
  });

  it("waits while the speaker is measured", async () => {
    localStorage.setItem("sp-eq-measure-dsp", "{}");
    await expect(switchEvening("a", true)).rejects.toThrow();
    expect(saves()).toBe(0);
  });

  it("keeps Home Assistant's presets in step with the version in use", async () => {
    await makePresets("a");
    const ids = saved().presets.a;
    const of = (id: string) => presets.find((p) => p.preset_id === id)!.config;
    expect(of(ids.normal)).toEqual(held.a);
    expect(isEvening(of(ids.evening))).toBe(true);
    expect(await keepPresets("a")).toBe("same");

    // another version, put on while evening mode is on
    held.a = withEvening(dsp({ output_gain: -7 }), DEFAULT_SOUND);
    expect(await keepPresets("a")).toBe("updated");
    expect(of(ids.normal).output_gain).toBe(-7);
    expect(withoutEvening(of(ids.evening)).output_gain).toBe(-7);

    // bare for a moment: it is being measured, perhaps from another device
    held.a = dsp({ filters: [] });
    expect(await keepPresets("a")).toBe("later");
    expect(of(ids.normal).output_gain).toBe(-7);
    expect(await keepPresets("a", true)).toBe("updated");

    presets = [];
    expect(await keepPresets("a")).toBe("missing");
  });

  it("makes a planned change once, and leaves it to Home Assistant when asked", async () => {
    api.state.value = ConnectionState.INITIALIZED;
    vi.spyOn(authManager, "hasScope").mockReturnValue(true);
    const night = at("2026-01-09T22:00:10+01:00");
    vi.setSystemTime(night);
    set({ plans: [plan()], by: "ha" });
    await runPlan();
    expect(saved().claims).toEqual({});

    set({ plans: [plan()], by: "app" });
    api.players.a.playback_state = PlaybackState.PLAYING;
    await runPlan();
    expect(Object.keys(saved().claims)).toEqual(["a", "b"]);
    expect(saves()).toBe(0);
    await runPlan();
    vi.setSystemTime(night + SETTLE_MS + 1000);
    await runPlan();
    expect(isEvening(held.a) && isEvening(held.b)).toBe(true);
    expect(saved().claims).toEqual({});
    const count = saves();
    vi.setSystemTime(night + 60_000);
    await runPlan();
    expect(saves()).toBe(count);

    // switched off by hand: it stays off
    vi.setSystemTime(night + 120_000);
    await switchByHand(["a"], false);
    await runPlan();
    expect(saved().claims).toEqual({});
    expect(isEvening(held.a)).toBe(false);
  });

  it("gives way to a page that claimed after it", async () => {
    api.state.value = ConnectionState.INITIALIZED;
    vi.spyOn(authManager, "hasScope").mockReturnValue(true);
    const night = at("2026-01-12T22:00:10+01:00");
    vi.setSystemTime(night);
    set({ plans: [plan({ player: "a" })] });
    await runPlan();
    const claims = saved().claims;
    // the other page's write landed last, and this one has not heard of it
    server.preferences = {
      [EVENING_PREFERENCE_KEY]: {
        ...saved(),
        claims: { a: { ...claims.a, by: "other" } },
      },
    };
    await runPlan();
    vi.setSystemTime(night + SETTLE_MS + 1000);
    await runPlan();
    expect(saves()).toBe(0);
    expect(saved().claims.a.by).toBe("other");
  });

  it("waits while a speaker seems to be measured from another device", async () => {
    api.state.value = ConnectionState.INITIALIZED;
    vi.spyOn(authManager, "hasScope").mockReturnValue(true);
    const night = at("2026-01-14T22:00:10+01:00");
    vi.setSystemTime(night);
    set({ plans: [plan({ player: "a" })] });
    const own = held.a;
    held.a = dsp({
      enabled: false,
      filters: [],
      input_gain: 0,
      output_gain: 0,
    });
    noteChange("a");
    await runPlan();
    expect(saved().claims).toEqual({});
    held.a = own;
    await runPlan();
    expect(Object.keys(saved().claims)).toEqual(["a"]);
  });
});

describe("the settings as they are stored", () => {
  it("survive rubbish", () => {
    const state = readState({
      sound: { bass: -99, treble: "x", maxVolume: 4, strength: "?" },
      plans: [
        { from: "25:00", to: "07:00" },
        { ...plan(), days: [1, 9, "2"] },
      ],
      claims: { a: null },
      done: { a: "x", b: 5 },
    });
    expect(state.sound).toEqual({ ...DEFAULT_SOUND, bass: -15, maxVolume: 10 });
    expect(state.plans).toHaveLength(1);
    expect(state.plans[0].days).toEqual([1]);
    expect(state.claims).toEqual({});
    expect(state.done).toEqual({ b: 5 });
    expect(readState(undefined).by).toBe("app");
  });

  it("become an automation for Home Assistant", () => {
    const yaml = automationYaml({
      name: 'Aften "stue"',
      playerId: "a",
      presets: { normal: "n1", evening: "e1" },
      plan: plan({ days: [5, 6], playing: "wait", from: "21:30" }),
      sound: { ...DEFAULT_SOUND, maxVolume: 35 },
      normalVolume: 90,
    });
    expect(yaml).toContain('alias: "Aften \\"stue\\""');
    expect(yaml).toContain('evening_at: "21:30:00"');
    expect(yaml).toContain("days: [fri, sat]");
    expect(yaml).toContain("wait_for_silence: true");
    expect(yaml).toContain("evening_volume: 35");
  });
});
