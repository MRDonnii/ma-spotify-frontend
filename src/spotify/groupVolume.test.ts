import { PLAYER_CONTROL_NONE, PlayerType } from "@/plugins/api/interfaces";
import { player } from "../../tests/fixtures/player";
import { describe, expect, it } from "vitest";
import {
  groupVolumeMembers,
  hasSpeakerVolumes,
  resolveVolumeGroup,
} from "./groupVolume";

const leader = player({
  player_id: "dining",
  name: "Dining room",
  group_members: ["dining", "kitchen", "living"],
});
const kitchen = player({
  player_id: "kitchen",
  name: "Kitchen",
  synced_to: "dining",
});
const living = player({ player_id: "living", name: "Living room" });
const office = player({ player_id: "office", name: "Office" });
const players = { dining: leader, kitchen, living, office };

describe("resolveVolumeGroup", () => {
  it("is the player itself when it leads a group", () => {
    expect(resolveVolumeGroup(leader, players)).toBe(leader);
  });

  it("is the leader a member is synced to", () => {
    expect(resolveVolumeGroup(kitchen, players)).toBe(leader);
  });

  it("is the group player a member is active in", () => {
    const party = player({
      player_id: "party",
      type: PlayerType.GROUP,
      group_members: ["office", "living"],
    });
    const member = { ...office, active_group: "party" };
    expect(resolveVolumeGroup(member, { ...players, party })).toBe(party);
  });

  it("is undefined for a player on its own", () => {
    expect(resolveVolumeGroup(office, players)).toBeUndefined();
    expect(resolveVolumeGroup(undefined, players)).toBeUndefined();
  });

  it("ignores a leader that no longer has members", () => {
    const alone = { ...leader, group_members: [] };
    expect(
      resolveVolumeGroup(kitchen, { ...players, dining: alone }),
    ).toBeUndefined();
  });
});

describe("groupVolumeMembers", () => {
  it("lists the leader and its members by name", () => {
    expect(groupVolumeMembers(leader, players).map((p) => p.player_id)).toEqual(
      ["dining", "kitchen", "living"],
    );
  });

  it("leaves out a group player itself, unavailable and fixed-volume speakers", () => {
    const party = player({
      player_id: "party",
      type: PlayerType.GROUP,
      group_members: ["office", "living", "kitchen", "gone"],
    });
    const list = groupVolumeMembers(party, {
      ...players,
      party,
      kitchen: { ...kitchen, available: false },
      living: { ...living, volume_control: PLAYER_CONTROL_NONE },
    });
    expect(list.map((p) => p.player_id)).toEqual(["office"]);
  });

  it("picks up a member as soon as it is added to the group", () => {
    const grown = {
      ...leader,
      group_members: [...leader.group_members, "office"],
    };
    expect(groupVolumeMembers(grown, players)).toHaveLength(4);
  });
});

describe("hasSpeakerVolumes", () => {
  it("needs two speakers in a sync group and one in a group player", () => {
    expect(hasSpeakerVolumes(leader, players)).toBe(true);
    expect(hasSpeakerVolumes(office, players)).toBe(false);
    const party = player({
      player_id: "party",
      type: PlayerType.GROUP,
      group_members: ["office"],
    });
    expect(hasSpeakerVolumes(party, { ...players, party })).toBe(true);
  });
});
