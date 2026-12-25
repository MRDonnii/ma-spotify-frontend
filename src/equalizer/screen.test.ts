// What a person sees, touches and hears read aloud. Claude AI, 2026-12-20.
import { i18n, switchLocale } from "@/plugins/i18n";
import { mount, type VueWrapper } from "@vue/test-utils";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

beforeAll(async () => {
  await switchLocale("da");
  await switchLocale("en");
});
import { defineComponent, h, nextTick, reactive, ref } from "vue";
import da from "./i18n/da.json";
import en from "./i18n/en.json";
import EqGraph from "./EqGraph.vue";
import { formatFreq, num } from "./format";
import { RESPONSE_FREQS } from "./measure/analysis";
import MeasureResult from "./measure/MeasureResult.vue";
import MeasureRun from "./measure/MeasureRun.vue";
import MeasureStatus from "./measure/MeasureStatus.vue";
import MeterBar from "./measure/MeterBar.vue";
import { useStepFocus } from "./measure/useStepFocus";
import type { MeasureFlow } from "./measure/useMeasureFlow";
import { emptyModel, newBand } from "./model";
import type { RoomMeasurement } from "./rooms/roomData";

const language = i18n.global.locale.value;
let shown: VueWrapper | undefined;
afterEach(() => {
  shown?.unmount();
  shown = undefined;
  i18n.global.locale.value = language;
  document.body.innerHTML = "";
});

const aFlow = (over: object = {}) =>
  reactive({
    step: "measure",
    odd: null,
    done: [],
    goal: 5,
    spot: 0,
    last: null,
    busy: false,
    progress: 0,
    wakeNeed: "none",
    wakePhase: "asleep",
    wakeLapsed: false,
    level: { rms: -54.4, peak: -30 },
    canMeasure: true,
    ...over,
  }) as unknown as MeasureFlow;
const heard = (problem?: string) => ({
  problem,
  snrDb: 50,
  delayS: 2,
  check: { peakDb: -12.34 },
});
/** What is on the screen before anything is unfolded. */
const atFirst = (w: VueWrapper) => {
  const copy = w.element.cloneNode(true) as HTMLElement;
  copy
    .querySelectorAll("details")
    .forEach((d) => d.replaceChildren(d.querySelector("summary")!));
  return copy.textContent ?? "";
};

const plugins = { plugins: [i18n] };

describe("numbers", () => {
  it("follow the language", () => {
    i18n.global.locale.value = "da";
    expect([num(-12.34, 1), num(2, 1, true), num(-0.01, 1)]).toEqual([
      "-12,3",
      "+2,0",
      "0,0",
    ]);
    expect([formatFreq(63.4), formatFreq(1250), formatFreq(12000)]).toEqual([
      "63 Hz",
      "1,25 kHz",
      "12 kHz",
    ]);
    i18n.global.locale.value = "en";
    expect([num(-12.34, 1), formatFreq(1250)]).toEqual(["-12.3", "1.25 kHz"]);
  });

  it("stay under the details while measuring", () => {
    i18n.global.locale.value = "da";
    shown = mount(MeasureRun, {
      global: plugins,
      props: {
        playerId: "p",
        flow: aFlow({ last: heard(), done: [{ ...heard(), spot: 0 }] }),
      },
    });
    expect(atFirst(shown)).toContain("God måling");
    expect(atFirst(shown)).not.toMatch(/dB|Signal/);
    expect(shown.find("details").text()).toContain("-12,3 dB");
  });

  it("stay under the details in the result", () => {
    i18n.global.locale.value = "da";
    const measurement: RoomMeasurement = {
      id: "m",
      date: "2026-01-01T12:00:00Z",
      positions: 3,
      // a tall peak in the bass
      db: RESPONSE_FREQS.map(
        (f) => 9 * Math.exp(-((Math.log2(f / 63) * 3) ** 2)),
      ),
      trust: "good",
      device: "Phone",
      calibrated: false,
    };
    shown = mount(MeasureResult, {
      global: plugins,
      props: {
        measurement,
        mics: {},
        playerId: "p",
        roomName: "Room",
        applying: false,
      },
    });
    expect(atFirst(shown)).not.toMatch(/\d dB|Q \d/);
    expect(shown.find("details").text()).toMatch(/-\d+,\d dB/);
  });
});

describe("the words of the main path", () => {
  const texts = (tree: object): string[] =>
    Object.values(tree).flatMap((v) =>
      typeof v === "string" ? [v] : texts(v),
    );
  it("are plain", () => {
    for (const { equalizer: t } of [da, en]) {
      const { details: _, quality: _q, ...measure } = t.measure;
      for (const text of texts({ ...measure, check: t.check.title, r: t.room }))
        expect(text).not.toMatch(
          /sweep|dBFS|\bDSP\b|headroom|preamp|klippe|\bclipp|placering|\bposition|\bQ\b/i,
        );
    }
  });
});

describe("the curve under a finger", () => {
  const place = (x = 0) => {
    const dot = shown!.findAll("circle").at(-1)!;
    return {
      clientX: Number(dot.attributes("cx")) + x,
      clientY: Number(dot.attributes("cy")),
    };
  };
  const draw = () => {
    const band = { ...newBand(1000), gain: 6 };
    shown = mount(EqGraph, {
      global: plugins,
      props: { model: { ...emptyModel(), bands: [band] } },
    });
    const svg = shown.find("svg").element;
    svg.setPointerCapture = () => undefined;
    svg.getBoundingClientRect = () =>
      ({ left: 0, top: 0, width: 600, height: 260 }) as DOMRect;
    return svg;
  };
  const pointer = (type: string, x = 0) =>
    shown!.find("svg").element.dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        pointerId: 1,
        pointerType: "touch",
        ...place(x),
      }),
    );
  const tap = () => {
    pointer("pointerdown");
    pointer("pointerup");
  };
  /** whether the page is kept still */
  const touch = async (dx: number) => {
    const event = new Event("touchstart", { bubbles: true, cancelable: true });
    Object.assign(event, { touches: [place(dx)] });
    shown!.find("svg").element.dispatchEvent(event);
    await nextTick();
    return event.defaultPrevented;
  };
  it("keeps the page still on the point that was tapped", async () => {
    draw();
    tap();
    expect(shown!.emitted("select")).toHaveLength(1);
    expect(await touch(15)).toBe(true);
    pointer("pointerdown");
    pointer("pointermove", 30);
    expect(shown!.emitted("drag")).toHaveLength(1);
  });
  it("moves no point that a finger only passes", async () => {
    draw();
    expect(await touch(0)).toBe(false);
    pointer("pointerdown");
    pointer("pointermove", 30);
    pointer("pointercancel", 30);
    expect(shown!.emitted()).not.toHaveProperty("drag");
    expect(shown!.emitted()).not.toHaveProperty("select");
  });
  it("forgets the tapped point once the page is scrolled", async () => {
    draw();
    tap();
    document.dispatchEvent(new Event("scroll"));
    expect(await touch(0)).toBe(false);
  });
  it("lets the page scroll everywhere else", async () => {
    draw();
    tap();
    expect(await touch(80)).toBe(false);
  });
  it("lets the wheel scroll the page, unless Shift is held", () => {
    const svg = draw();
    const wheel = (shiftKey: boolean) => {
      // the test browser's own wheel events know no Shift
      const e = Object.assign(
        new MouseEvent("wheel", {
          bubbles: true,
          cancelable: true,
          shiftKey,
          ...place(),
        }),
        { deltaY: -100 },
      );
      svg.dispatchEvent(e);
      return e.defaultPrevented;
    };
    expect(wheel(false)).toBe(false);
    expect(shown!.emitted("q")).toBeUndefined();
    expect(wheel(true)).toBe(true);
    expect(shown!.emitted("q")).toHaveLength(1);
  });
});

it("does not make an iPhone zoom in on a field", () => {
  const css = readFileSync(join(__dirname, "equalizer.css"), "utf8");
  const coarse = css.slice(css.indexOf("(pointer: coarse)"));
  expect(coarse).toMatch(
    /:is\(select, input:not\(\[type="file"\]\)\)\s*\{\s*font-size: 16px !important;/,
  );
  // the same editor is also part of a speaker's DSP settings
  const editor = readFileSync(join(__dirname, "EqFilterEditor.vue"), "utf8");
  expect(editor).toContain("eq-touch");
  expect(editor).toContain("./equalizer.css");
});

it("shows the loudest moment on the level meter", () => {
  shown = mount(MeterBar, { props: { level: { rms: -40, peak: -7 } } });
  const marker = shown.findAll("[style]").at(-1)!;
  expect(marker.attributes("style")).toContain("left: 90%");
  expect(marker.classes()).toContain("bg-foreground/70");
});

describe("read aloud", () => {
  it("says how it went and where to go next, and is silent while listening", async () => {
    const flow = aFlow();
    shown = mount(MeasureStatus, { props: { flow } });
    const status = shown.find('[role="status"]');
    expect(status.exists()).toBe(true);
    // the phone's own voice would end up in the recording
    Object.assign(flow, { busy: true, progress: 0.4 });
    await nextTick();
    expect(status.text()).toBe("");
    flow.progress = 1;
    await nextTick();
    expect(status.text()).toBe(en.equalizer.measure.analysing);
    Object.assign(flow, { busy: false, last: heard(), spot: 1 });
    await nextTick();
    expect(status.text()).toContain(en.equalizer.measure.good);
    expect(status.text()).toContain("2 of 5");
    flow.last = heard("too_quiet") as MeasureFlow["last"];
    await nextTick();
    expect(status.text()).toContain(en.equalizer.measure.problem.too_quiet);
    Object.assign(flow, {
      wakeNeed: "required",
      wakePhase: "ready",
      last: null,
    });
    await nextTick();
    expect(status.text()).toContain(en.equalizer.measure.wake_help_ready);
    Object.assign(flow, { odd: 0, done: [{ spot: 2 }] });
    await nextTick();
    expect(status.text()).toContain("3");
    expect(status.text()).toContain(en.equalizer.measure.odd_help);
  });

  it("moves to the heading of a new step, and back to the button after a place", async () => {
    const open = ref(true);
    const step = ref("setup");
    const busy = ref(false);
    shown = mount(
      defineComponent({
        setup() {
          useStepFocus(open, step, busy);
          return () =>
            h("div", { class: "eq-measure", tabindex: -1 }, [
              h("h2", { "data-slot": "dialog-title" }, "title"),
              step.value === "measure"
                ? h("p", { "data-eq-heading": "" }, "place")
                : null,
              h("button", { class: "eq-big", disabled: busy.value }, "go"),
            ]);
        },
      }),
      { attachTo: document.body },
    );
    const settle = async () => {
      await nextTick();
      await nextTick();
    };
    step.value = "measure";
    await settle();
    expect(document.activeElement?.textContent).toBe("place");
    busy.value = true;
    await settle();
    (document.activeElement as HTMLElement).blur();
    busy.value = false;
    await settle();
    expect(document.activeElement?.textContent).toBe("go");
    step.value = "result";
    await settle();
    expect(document.activeElement?.textContent).toBe("title");
  });
});
