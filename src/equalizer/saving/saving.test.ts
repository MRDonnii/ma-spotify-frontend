// Scrolling past changes nothing, and nothing is saved before it is asked for.
// Claude AI, 2026-12-23.
import { i18n } from "@/plugins/i18n";
import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent, h, ref } from "vue";
import { createMemoryHistory, createRouter, RouterView } from "vue-router";
import RoomTone from "../rooms/RoomTone.vue";
import { guardScrolling } from "./scrollGuard";
import UnsavedBar from "./UnsavedBar.vue";

afterEach(() => (document.body.innerHTML = ""));

describe("a finger on a slider", () => {
  const seen: string[] = [];
  let thumb: HTMLElement;
  const touch = (type: string, x: number, y: number, pointerType = "touch") =>
    thumb.dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        pointerId: 1,
        pointerType,
        clientX: x,
        clientY: y,
      }),
    );
  beforeEach(() => {
    guardScrolling();
    seen.length = 0;
    document.body.innerHTML =
      '<div class="eq-root"><span data-slot="slider"><i></i></span><input type="number"></div>';
    thumb = document.querySelector("i")!;
    for (const type of ["pointerdown", "pointermove", "pointerup"])
      thumb.parentElement!.addEventListener(type, () => seen.push(type));
  });

  it("does nothing on its way down the page, or with a tap", () => {
    touch("pointerdown", 50, 50);
    touch("pointermove", 53, 90);
    touch("pointercancel", 53, 90);
    touch("pointerdown", 50, 50);
    touch("pointerup", 51, 50);
    expect(seen).toEqual([]);
  });

  it("moves the slider once it goes sideways", () => {
    touch("pointerdown", 50, 50);
    touch("pointermove", 54, 50);
    expect(seen).toEqual([]);
    touch("pointermove", 62, 52);
    touch("pointerup", 62, 52);
    expect(seen).toEqual(["pointerdown", "pointermove", "pointerup"]);
  });

  it("leaves the mouse alone", () => {
    touch("pointerdown", 50, 50, "mouse");
    expect(seen).toEqual(["pointerdown"]);
  });

  it("lets the wheel scroll past a number field", () => {
    const field = document.querySelector("input")!;
    field.focus();
    field.dispatchEvent(new WheelEvent("wheel", { bubbles: true }));
    expect(document.activeElement).not.toBe(field);
  });
});

/** a page with something unsaved, and one to go to */
async function page(save: () => Promise<boolean>) {
  const unsaved = ref(true);
  const discard = vi.fn(() => void (unsaved.value = false));
  const Page = defineComponent(
    () => () =>
      h(UnsavedBar, { unsaved: unsaved.value, text: "Changed", save, discard }),
  );
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: "/", component: Page },
      { path: "/away", component: { render: () => null } },
    ],
  });
  await router.push("/");
  const shown = mount(RouterView, {
    attachTo: document.body,
    global: { plugins: [router, i18n] },
  });
  await flushPromises();
  const press = async (label: string) => {
    const found = [...document.querySelectorAll("button")].filter(
      (b) => b.textContent?.trim() === i18n.global.t(label),
    );
    found.at(-1)!.click();
    await flushPromises();
  };
  return { router, shown, discard, press };
}

describe("leaving with something unsaved", () => {
  it("asks, and stays when it is told to", async () => {
    const save = vi.fn(async () => true);
    const { router, press, discard, shown } = await page(save);
    const going = router.push("/away");
    await flushPromises();
    await press("equalizer.leave.stay");
    await going;
    expect(router.currentRoute.value.path).toBe("/");
    expect(save).not.toHaveBeenCalled();
    expect(discard).not.toHaveBeenCalled();
    shown.unmount();
  });

  it("leaves without saving", async () => {
    const save = vi.fn(async () => true);
    const { router, press, discard, shown } = await page(save);
    const going = router.push("/away");
    await flushPromises();
    await press("equalizer.leave.discard");
    await going;
    expect(router.currentRoute.value.path).toBe("/away");
    expect(discard).toHaveBeenCalledOnce();
    expect(save).not.toHaveBeenCalled();
    shown.unmount();
  });

  it("stays when it could not be saved, and leaves when it could", async () => {
    const save = vi.fn(async () => true).mockResolvedValueOnce(false);
    const { router, press, shown } = await page(save);
    for (const path of ["/", "/away"]) {
      const going = router.push("/away");
      await flushPromises();
      await press("equalizer.save");
      await going;
      expect(router.currentRoute.value.path).toBe(path);
    }
    shown.unmount();
  });
});

it("sends bass and treble to the speaker only when they are saved", async () => {
  vi.useFakeTimers();
  const save = vi.fn(async () => true);
  const shown = mount(RoomTone, {
    props: { version: 1, disabled: false, save },
    global: { plugins: [i18n], stubs: { LeaveGuard: true } },
  });
  const bar = '[data-testid="eq-unsaved"]';
  expect(shown.find(bar).exists()).toBe(false);
  // more bass, twice
  const more = shown
    .findAll("button")
    .find((b) => b.html().includes("lucide-plus"))!;
  await more.trigger("click");
  await more.trigger("click");
  await vi.advanceTimersByTimeAsync(60_000);
  expect(save).not.toHaveBeenCalled();
  await shown.get(bar).findAll("button")[1].trigger("click");
  expect(save).toHaveBeenCalledWith(1, 0);
  await shown.setProps({ tone: { bass: 1, treble: 0 } });
  expect(shown.find(bar).exists()).toBe(false);
  shown.unmount();
  vi.useRealTimers();
});
