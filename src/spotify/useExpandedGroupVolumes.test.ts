import type { Player } from "@/plugins/api/interfaces";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { nextTick, reactive, ref } from "vue";
import { player } from "../../tests/fixtures/player";
import { useExpandedGroupVolumes } from "./useExpandedGroupVolumes";

vi.mock("@/plugins/api", async () => {
  const { reactive } = await vi.importActual<typeof import("vue")>("vue");
  const api = reactive({ players: {} as Record<string, Player> });
  return { api, default: api };
});

const { api } = await import("@/plugins/api");

function setup() {
  const open = ref(false);
  const expandedVolumes = reactive(new Set<string>());
  const expandedMembers = reactive(new Set<string>());
  useExpandedGroupVolumes({
    players: () => Object.values(api.players),
    isOpen: () => open.value,
    expandedVolumes,
    expandedMembers,
  });
  return { open, expandedVolumes, expandedMembers };
}

describe("useExpandedGroupVolumes", () => {
  beforeEach(() => {
    api.players = {
      dining: player({
        player_id: "dining",
        name: "Dining",
        group_members: ["dining", "kitchen"],
      }),
      kitchen: player({ player_id: "kitchen", name: "Kitchen" }),
      office: player({ player_id: "office", name: "Office" }),
    };
  });

  it("opens the speaker volumes of a group when the list opens", async () => {
    const { open, expandedVolumes } = setup();
    expect(expandedVolumes.size).toBe(0);
    open.value = true;
    await nextTick();
    expect([...expandedVolumes]).toEqual(["dining"]);
  });

  it("opens them for a group formed while the list is open, and lets the chevron fold them", async () => {
    const { open, expandedVolumes } = setup();
    open.value = true;
    await nextTick();
    expandedVolumes.delete("dining");
    api.players.office.group_members = ["office", "kitchen"];
    await nextTick();
    expect([...expandedVolumes]).toEqual(["office"]);
  });

  it("leaves a group with its picker open alone until the picker closes", async () => {
    const { open, expandedVolumes, expandedMembers } = setup();
    expandedMembers.add("dining");
    open.value = true;
    await nextTick();
    expect(expandedVolumes.has("dining")).toBe(false);
    expandedMembers.delete("dining");
    await nextTick();
    expect(expandedVolumes.has("dining")).toBe(true);
  });
});
