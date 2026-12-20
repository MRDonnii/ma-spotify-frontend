// The speaker check: what is found wrong with made-up speakers, and that its buttons only send
// what they say. Claude AI, 2026-12-20.
import { api } from "@/plugins/api";
import {
  DSPFilterType,
  PlayerFeature,
  type DSPConfig,
  type Player,
  type ServerInfoMessage,
} from "@/plugins/api/interfaces";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { toast } from "vue-sonner";
import { player } from "../../../../tests/fixtures/player";
import { fixSpeaker, playTestSound, TEST_SOUND_FILE } from "./actions";
import { CHECK_BLUEPRINT_PATH, checkAutomationYaml } from "./homeassistant";
import { agoText, lastSeen, speakerProblems } from "./problems";

vi.mock("vue-sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}));

const dspOn: DSPConfig = {
  enabled: true,
  filters: [{ type: DSPFilterType.TONE_CONTROL, enabled: true } as never],
  input_gain: 0,
  output_gain: 0,
};
const kinds = (p: Player, dsp?: DSPConfig) =>
  speakerProblems(p, dsp).map((x) => [x.kind, x.fix ?? null, x.note ?? null]);

describe("problems", () => {
  it("finds nothing wrong with a normal speaker", () => {
    expect(speakerProblems(player(), dspOn)).toEqual([]);
  });

  it("says when a speaker was last seen, and offers no button", () => {
    const p = {
      ...player({ available: false, volume_muted: true }),
      last_seen: 1_000_000,
    };
    expect(kinds(p)).toEqual([["unavailable", null, null]]);
    expect(lastSeen(p)).toBe(1_000_000);
    expect(agoText(1_000_000, 1_000_000 + 3 * 3600 + 120)).toBe("3 hours ago");
    expect(agoText(1_000_000, 1_000_010)).toBe("this minute");
    const since = { ...player({ available: false }), unavailable_since: 5 };
    expect(lastSeen(since)).toBe(5);
    expect(lastSeen(player())).toBeNull();
  });

  it("offers to unmute a muted speaker and switch on one that is off", () => {
    expect(kinds(player({ volume_muted: true }))).toEqual([
      ["muted", "unmute", null],
    ]);
    expect(kinds(player({ powered: false }))).toEqual([["off", "power", null]]);
    // nothing to switch with
    expect(kinds(player({ powered: false, power_control: "none" }))).toEqual(
      [],
    );
  });

  it("offers to take a speaker out of a group, and says the EQ is off there", () => {
    const follows = player({ player_id: "b", synced_to: "a" });
    expect(kinds(follows, dspOn)).toEqual([
      ["grouped", "ungroup", null],
      ["dsp_group", null, "follows"],
    ]);
    // its own DSP is off anyway: nothing is lost
    expect(kinds(follows, { ...dspOn, enabled: false })).toEqual([
      ["grouped", "ungroup", null],
    ]);
    const leads = player({ player_id: "a", group_members: ["a", "b"] });
    expect(kinds(leads, dspOn)).toEqual([["dsp_group", null, "leads_group"]]);
    const canDsp = player({
      player_id: "a",
      group_members: ["a", "b"],
      supported_features: [PlayerFeature.MULTI_DEVICE_DSP],
    });
    expect(kinds(canDsp, dspOn)).toEqual([]);
    // a member of a group player: ungrouping would stop the whole group, so no button
    expect(kinds(player({ active_group: "g" }))).toEqual([
      ["grouped", null, null],
    ]);
  });

  it("notes a volume of 0 and a switched-off speaker", () => {
    expect(kinds(player({ volume_level: 0 }))).toEqual([
      ["volume_zero", null, null],
    ]);
    expect(kinds(player({ volume_level: 0, volume_control: "none" }))).toEqual(
      [],
    );
    expect(kinds(player({ enabled: false, available: false }))).toEqual([
      ["disabled", null, null],
    ]);
  });
});

describe("buttons", () => {
  let send: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    send = vi.spyOn(api, "sendCommand").mockResolvedValue(undefined as never);
    api.serverInfo.value = {
      base_url: "http://music.example:8095/",
    } as ServerInfoMessage;
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.mocked(toast.success).mockClear();
    vi.mocked(toast.error).mockClear();
    api.serverInfo.value = undefined;
  });

  it("plays the test sound as an announcement and touches no queue", async () => {
    expect(await playTestSound("kitchen", "Kitchen")).toBe(true);
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith(
      "players/cmd/play_announcement",
      {
        player_id: "kitchen",
        url: `http://music.example:8095/${TEST_SOUND_FILE}`,
        pre_announce: false,
      },
      { suppressGlobalError: true },
    );
    expect(toast.success).toHaveBeenCalledOnce();
  });

  it("says so in plain words when the test sound fails or has no address", async () => {
    send.mockRejectedValueOnce(new Error("player off"));
    expect(await playTestSound("kitchen", "Kitchen")).toBe(false);
    expect(toast.error).toHaveBeenCalledOnce();
    api.serverInfo.value = undefined;
    expect(await playTestSound("kitchen", "Kitchen")).toBe(false);
    expect(send).toHaveBeenCalledTimes(1);
    expect(toast.error).toHaveBeenCalledTimes(2);
  });

  it("sends the one command each fix stands for", async () => {
    await fixSpeaker("kitchen", "Kitchen", "unmute");
    await fixSpeaker("kitchen", "Kitchen", "power");
    await fixSpeaker("kitchen", "Kitchen", "ungroup");
    expect(send.mock.calls.map((c: unknown[]) => [c[0], c[1]])).toEqual([
      ["players/cmd/volume_mute", { player_id: "kitchen", muted: false }],
      ["players/cmd/power", { player_id: "kitchen", powered: true }],
      ["players/cmd/ungroup", { player_id: "kitchen" }],
    ]);
    expect(toast.success).toHaveBeenCalledTimes(3);
  });
});

describe("Home Assistant", () => {
  it("makes an automation with a placeholder per speaker", () => {
    const yaml = checkAutomationYaml(["Kitchen", "Living  room"], "Check");
    expect(yaml).toContain(`path: ${CHECK_BLUEPRINT_PATH}`);
    expect(yaml).toContain("      - media_player.CHANGE_ME  # Kitchen\n");
    expect(yaml).toContain("      - media_player.CHANGE_ME  # Living room\n");
    expect(checkAutomationYaml([], "Check")).toContain(
      "      - media_player.CHANGE_ME\n",
    );
  });
});
