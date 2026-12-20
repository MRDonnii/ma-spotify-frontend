// The guide for one player: the room as it is being drawn, what is measured in it, undo, the
// animated way to the best placement, and saving shortly after the last change.
// Claude AI, 2026-12-20.
import { $t } from "@/plugins/i18n";
import { useDebounceFn, usePreferredReducedMotion } from "@vueuse/core";
import {
  computed,
  onBeforeUnmount,
  onMounted,
  ref,
  shallowRef,
  toRaw,
  watch,
  type Ref,
} from "vue";
import { toast } from "vue-sonner";
import type { StepFocus } from "./catalogue";
import { measure, type Layout, type Measure } from "./layout";
import {
  atItsBest,
  newPlacement,
  tidy,
  toRoomPlan,
  withSpeaker,
  type Placement,
} from "./placementData";
import { resolveSpeaker, type SpeakerChoice } from "./resolve";
import { savedPlacement, savePlacement } from "./usePlacements";

export type DrawingMode = "speakers" | "room" | "mics";

const SAVE_DELAY_MS = 900;
const MAX_UNDO = 40;
const ANIMATION_MS = 900;
const ease = (t: number) => 1 - (1 - t) ** 3;

export function usePlacementPage(playerId: Ref<string>) {
  const data = shallowRef<Placement | null>(null);
  const mode = ref<DrawingMode>("speakers");
  /** what the step being read is about */
  const focus = ref<StepFocus | null>(null);
  const history = shallowRef<Placement[]>([]);
  /** what the room had no space for, after the best placement was shown */
  const best = shallowRef<{ compromises: Measure[] } | null>(null);

  const speaker = computed(() =>
    data.value ? resolveSpeaker(data.value.speaker, data.value.asPair) : null,
  );
  const measures = computed(() =>
    data.value && speaker.value
      ? measure(data.value.layout, speaker.value)
      : [],
  );
  const plan = computed(() => data.value && toRoomPlan(data.value));

  // ---------- saving ----------
  let unsaved: { id: string; value: Placement | null } | null = null;
  async function flush() {
    const change = unsaved;
    unsaved = null;
    if (change && !(await savePlacement(change.id, change.value)))
      toast.error($t("equalizer.room.save_failed"));
  }
  const flushSoon = useDebounceFn(flush, SAVE_DELAY_MS);
  function save() {
    unsaved = { id: playerId.value, value: data.value };
    void flushSoon();
  }

  // ---------- changing ----------
  /** Before a change that can be taken back; a drag is one. */
  function remember() {
    if (!data.value) return;
    history.value = [...history.value.slice(1 - MAX_UNDO), data.value];
  }
  function put(next: Placement) {
    data.value = tidy(toRaw(next));
    best.value = null;
    save();
  }
  function edit(change: (p: Placement) => Placement) {
    if (!data.value) return;
    stopAnimation();
    put(change(data.value));
  }
  /** The same, as one step that can be taken back. */
  function change(how: (p: Placement) => Placement) {
    remember();
    edit(how);
  }
  function undo() {
    const last = history.value.at(-1);
    if (!last) return;
    stopAnimation();
    history.value = history.value.slice(0, -1);
    best.value = null;
    data.value = last;
    save();
  }

  function choose(choice: SpeakerChoice) {
    remember();
    put(data.value ? withSpeaker(data.value, choice) : newPlacement(choice));
    focus.value = null;
  }
  const setPair = (asPair: boolean) =>
    change((p) => withSpeaker(p, p.speaker, asPair));
  function toggleStep(index: number) {
    edit((p) => ({
      ...p,
      done: p.done.includes(index)
        ? p.done.filter((i) => i !== index)
        : [...p.done, index],
    }));
  }

  // ---------- the best placement ----------
  const motion = usePreferredReducedMotion();
  let frame = 0;
  function stopAnimation() {
    cancelAnimationFrame(frame);
    frame = 0;
  }
  function showBest(moveSeat: boolean) {
    const from = data.value;
    if (!from) return;
    stopAnimation();
    remember();
    const { placement: to, compromises } = atItsBest(from, moveSeat);
    const arrive = () => {
      data.value = to;
      best.value = { compromises };
      save();
    };
    if (motion.value === "reduce") {
      arrive();
      return;
    }
    const start = performance.now();
    const between = (a: number, b: number, t: number) => a + (b - a) * t;
    const step = (now: number) => {
      const t = ease(Math.min(1, (now - start) / ANIMATION_MS));
      if (t >= 1) {
        arrive();
        return;
      }
      const point = <P extends { x: number; y: number }>(a: P, b: P): P => ({
        ...b,
        x: between(a.x, b.x, t),
        y: between(a.y, b.y, t),
      });
      const layout: Layout = {
        ...to.layout,
        seat: point(from.layout.seat, to.layout.seat),
        speakers: to.layout.speakers.map((s, i) => ({
          ...point(from.layout.speakers[i], s),
          toe: between(from.layout.speakers[i].toe, s.toe, t),
        })),
      };
      data.value = {
        ...to,
        layout,
        furniture: to.furniture.map((f, i) => point(from.furniture[i], f)),
      };
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
  }

  watch(
    playerId,
    () => {
      stopAnimation();
      void flush();
      data.value = savedPlacement(playerId.value);
      history.value = [];
      best.value = null;
      focus.value = null;
      mode.value = "speakers";
    },
    { immediate: true },
  );
  // a phone may put the page away without closing it
  const onHide = () => {
    if (document.visibilityState === "hidden") void flush();
  };
  onMounted(() => document.addEventListener("visibilitychange", onHide));
  onBeforeUnmount(() => {
    document.removeEventListener("visibilitychange", onHide);
    stopAnimation();
    void flush();
  });

  return {
    data,
    mode,
    focus,
    best,
    speaker,
    measures,
    plan,
    canUndo: computed(() => history.value.length > 0),
    remember,
    edit,
    change,
    undo,
    choose,
    setPair,
    toggleStep,
    showBest,
  };
}
export type PlacementPage = ReturnType<typeof usePlacementPage>;
