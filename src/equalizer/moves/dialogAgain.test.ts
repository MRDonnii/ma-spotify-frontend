// A speaker that is unplugged to be moved can leave the page, which takes the dialog away and
// makes a new one, open already, when it is back. Claude AI, 2026-12-20.
import { api } from "@/plugins/api";
import { mount } from "@vue/test-utils";
import { afterEach, expect, it, vi } from "vitest";
import { player } from "../../../tests/fixtures/player";
import RoomMeasureDialog from "../measure/RoomMeasureDialog.vue";

afterEach(() => {
  delete api.players.a;
  vi.restoreAllMocks();
});

it("is set up as usual when it is made open", () => {
  api.players.a = player({ player_id: "a", name: "Room", available: true });
  const plan = vi
    .spyOn(api, "getDSPConfig")
    .mockResolvedValue({ enabled: false, filters: [] } as never);
  vi.spyOn(api, "getPlayerConfigValue").mockResolvedValue("auto");
  const props = {
    playerId: "a",
    roomName: "Room",
    checking: false,
    moving: true,
    mics: {},
    applying: false,
  };
  const make = (open: boolean) =>
    mount(RoomMeasureDialog, { props: { ...props, open }, shallow: true });
  make(false).unmount();
  expect(plan).not.toHaveBeenCalled();
  make(true).unmount();
  expect(plan).toHaveBeenCalledWith("a");
});
