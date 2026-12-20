// Wake-ups as stored, and the automation made from one. Claude AI, 2026-12-20.
import { api } from "@/plugins/api";
import type { User } from "@/plugins/api/interfaces";
import { store } from "@/plugins/store";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { user } from "../../../../tests/fixtures/user";
import { updateWake, wakeState } from "./store";
import {
  cleanAlarm,
  onFullScale,
  packWake,
  readWake,
  volumes,
  WAKE_PREFERENCE_KEY,
  wakeYaml,
  type Alarm,
} from "./wake";

const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const alarm = (part: Partial<Alarm> = {}): Alarm => ({
  id: "w1",
  name: "Weekdays",
  playerId: "kitchen",
  time: "06:45",
  days: [1, 2, 3, 4, 5],
  media: {
    uri: "library://playlist/12",
    name: "Morning",
    mediaType: "playlist",
  },
  shuffle: true,
  startVolume: 5,
  targetVolume: 25,
  fadeMinutes: 10,
  ...part,
});

describe("a wake-up as stored", () => {
  it("keeps the volumes within 0-100 and the start below the target", () => {
    expect(volumes(5, 25)).toEqual({ startVolume: 5, targetVolume: 25 });
    expect(volumes(-10, 250)).toEqual({ startVolume: 0, targetVolume: 100 });
    expect(volumes(40, 30)).toEqual({ startVolume: 29, targetVolume: 30 });
    expect(volumes(10, 0)).toEqual({ startVolume: 0, targetVolume: 1 });
    expect(volumes("x", null)).toEqual({ startVolume: 5, targetVolume: 25 });
  });

  it("drops what Home Assistant could not run, and cleans the rest", () => {
    expect(cleanAlarm({ playerId: "a" })).toBeNull();
    expect(cleanAlarm({ media: { uri: "x" } })).toBeNull();
    const a = cleanAlarm({
      playerId: "a",
      time: "25:00",
      days: [5, 1, 1, 9, 0],
      media: { uri: " library://playlist/1 " },
      fadeMinutes: 500,
    })!;
    expect(a.time).toBe("07:00");
    expect(a.days).toEqual([1, 5, 0]);
    expect(a.media).toEqual({
      uri: "library://playlist/1",
      name: " library://playlist/1 ",
      mediaType: "playlist",
    });
    expect(a.fadeMinutes).toBe(60);
    expect(a.id).toBeTruthy();
  });

  it("reads and packs the preference with its format", () => {
    const packed = packWake([alarm(), { ...alarm(), playerId: "" }]);
    expect(packed.v).toBe(1);
    expect(packed.alarms).toEqual([alarm()]);
    expect(readWake(copy(packed))).toEqual({ alarms: [alarm()], newer: false });
    expect(readWake({ v: 2, alarms: [] }).newer).toBe(true);
    expect(readWake(undefined)).toEqual({ alarms: [], newer: false });
  });
});

describe("the automation for Home Assistant", () => {
  it("fills in the blueprint, with the speaker chosen there", () => {
    const yaml = wakeYaml(alarm(), 'Wake-up "kitchen"', "Kitchen\nspeaker");
    expect(yaml).toContain('alias: "Wake-up \\"kitchen\\""');
    expect(yaml).toContain("path: music_assistant/wake-up-music.yaml");
    expect(yaml).toContain("player: media_player.CHANGE_ME");
    expect(yaml).toContain(
      "# the speaker in Music Assistant: Kitchen speaker\n",
    );
    expect(yaml).toContain('wake_at: "06:45:00"');
    expect(yaml).toContain("days: [mon, tue, wed, thu, fri]");
    expect(yaml).toContain('media_id: "library://playlist/12"');
    expect(yaml).toContain('media_type: "playlist"');
    expect(yaml).toContain("shuffle: true");
    expect(yaml).toContain("start_volume: 5\n");
    expect(yaml).toContain("target_volume: 25\n");
    expect(yaml).toContain("fade_minutes: 10\n");
    expect(yaml).toContain("# enabled_switch: input_boolean.CHANGE_ME");
  });

  it("quotes the music and keeps the volumes in order", () => {
    const yaml = wakeYaml(
      alarm({
        media: { uri: 'spotify://playlist/a: "b"', name: "", mediaType: "" },
        days: [0, 6],
        startVolume: 80,
        targetVolume: 140,
        shuffle: false,
      }),
      "x",
      "y",
    );
    expect(yaml).toContain('media_id: "spotify://playlist/a: \\"b\\""');
    expect(yaml).toContain('media_type: "playlist"');
    expect(yaml).toContain("days: [sat, sun]");
    expect(yaml).toContain("start_volume: 80\n");
    expect(yaml).toContain("target_volume: 100\n");
    expect(yaml).toContain("shuffle: false");
    expect(
      wakeYaml(alarm({ startVolume: 50, targetVolume: 20 }), "x", "y"),
    ).toContain("start_volume: 19\n");
  });

  it("says what a volume is with the room's limit", () => {
    expect(onFullScale(25, 40)).toBe(10);
    expect(onFullScale(25, 100)).toBe(25);
  });
});

describe("saving wake-ups", () => {
  let server: User;
  beforeEach(() => {
    server = user({ preferences: {} });
    store.currentUser = copy(server);
    vi.spyOn(api, "getCurrentUserInfo").mockImplementation(async () =>
      copy(server),
    );
    vi.spyOn(api, "updateUser").mockImplementation(async (_id, updates) => {
      server = { ...server, preferences: copy(updates.preferences!) };
      return copy(server);
    });
  });
  afterEach(() => {
    vi.restoreAllMocks();
    store.currentUser = undefined;
  });

  it("changes what the server has now, not an old copy", async () => {
    expect(await updateWake((a) => [...a, alarm()])).toBe(true);
    // another device adds one meanwhile
    server = {
      ...server,
      preferences: {
        [WAKE_PREFERENCE_KEY]: packWake([alarm(), alarm({ id: "w2" })]),
      },
    };
    expect(await updateWake((a) => a.filter((x) => x.id !== "w1"))).toBe(true);
    expect(readWake(server.preferences![WAKE_PREFERENCE_KEY]).alarms).toEqual([
      alarm({ id: "w2" }),
    ]);
    expect(wakeState.value.alarms.map((a) => a.id)).toEqual(["w2"]);
  });

  it("does not write over a newer format", async () => {
    server = {
      ...server,
      preferences: { [WAKE_PREFERENCE_KEY]: { v: 2, alarms: [] } },
    };
    expect(await updateWake((a) => [...a, alarm()])).toBe(false);
    expect(api.updateUser).not.toHaveBeenCalled();
  });
});
