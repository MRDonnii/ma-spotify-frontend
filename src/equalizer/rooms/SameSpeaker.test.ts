import { api } from "@/plugins/api";
import type { User } from "@/plugins/api/interfaces";
import { store } from "@/plugins/store";
import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, expect, it, vi } from "vitest";
import { player } from "../../../tests/fixtures/player";
import { user } from "../../../tests/fixtures/user";
import { emptyModel } from "../model";
import { NO_CHAIN } from "./chain";
import { addVersion, emptyRoom, packRooms } from "./roomData";
import SameSpeaker from "./SameSpeaker.vue";
import { ROOMS_PREFERENCE_KEY } from "./useRooms";

const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
afterEach(() => {
  vi.restoreAllMocks();
  delete api.players.new;
  store.currentUser = undefined;
});

it("suggests the speaker with the same name, and moves nothing before it is confirmed", async () => {
  const old = addVersion(emptyRoom(), {
    date: "2026-01-01",
    model: emptyModel(),
    chain: NO_CHAIN,
  }).room;
  let server: User = user({
    preferences: {
      [ROOMS_PREFERENCE_KEY]: packRooms({ rooms: { old }, mics: {} }),
    },
  });
  store.currentUser = copy(server);
  vi.spyOn(api, "getCurrentUserInfo").mockImplementation(async () =>
    copy(server),
  );
  const save = vi
    .spyOn(api, "updateUser")
    .mockImplementation(async (_id, updates) => {
      server = { ...server, preferences: copy(updates.preferences!) };
      return copy(server);
    });
  api.players.new = player({ player_id: "new", name: "Room" });
  const wrapper = mount(SameSpeaker, {
    props: { from: "old", name: "Room" },
    attachTo: document.body,
  });
  await flushPromises();
  expect(wrapper.find("select").element.value).toBe("new");
  await wrapper.find("button").trigger("click");
  await flushPromises();
  expect(save).not.toHaveBeenCalled();
  const buttons = [
    ...document.querySelectorAll<HTMLButtonElement>(
      "[role=alertdialog] button",
    ),
  ];
  buttons.at(-1)!.click();
  await flushPromises();
  await vi.waitFor(() => expect(wrapper.emitted("moved")).toEqual([["new"]]));
  const { rooms } = server.preferences![ROOMS_PREFERENCE_KEY] as {
    rooms: object;
  };
  expect(Object.keys(rooms)).toEqual(["new"]);
  wrapper.unmount();
});
