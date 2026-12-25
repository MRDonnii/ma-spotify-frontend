// Scrolling past must never change a sound. A finger that lands on a slider scrolls the page, and
// moves the slider only once it goes sideways; the wheel over a number field scrolls as well.
// Listens on the document, ahead of the sliders themselves, so every slider of the pages marked
// with these classes is covered (equalizer.css lets the browser scroll there). Claude AI, 2026-12-23.
const PAGES = [".eq-root", ".eq-touch", ".eq-guard"];
const inPages = (what: string) => PAGES.map((p) => `${p} ${what}`).join(",");
const SLIDER = inPages('[data-slot="slider"]');
const FIELD = inPages(':is(input[type="number"], select)');
/** how far a finger goes before it is clear where it is heading */
const DECIDE_PX = 8;

let waiting: { id: number; x: number; y: number; target: Element } | null =
  null;
let handingOver = false;

function onDown(e: PointerEvent) {
  if (handingOver || (e.pointerType !== "touch" && e.pointerType !== "pen"))
    return;
  const target = e.target;
  if (!(target instanceof Element) || !target.closest(SLIDER)) return;
  e.stopPropagation();
  waiting ??= { id: e.pointerId, x: e.clientX, y: e.clientY, target };
}
function onMove(e: PointerEvent) {
  if (waiting?.id !== e.pointerId) return;
  const dx = Math.abs(e.clientX - waiting.x);
  const dy = Math.abs(e.clientY - waiting.y);
  if (dx < DECIDE_PX || dx <= dy) {
    e.stopPropagation();
    return;
  }
  // sideways: the slider gets its touch now, where the finger is
  const { target } = waiting;
  waiting = null;
  handingOver = true;
  try {
    target.dispatchEvent(new PointerEvent("pointerdown", e));
  } finally {
    handingOver = false;
  }
}
function onEnd(e: PointerEvent) {
  if (waiting?.id !== e.pointerId) return;
  waiting = null;
  e.stopPropagation();
}
function onWheel(e: WheelEvent) {
  const field = document.activeElement;
  if (
    field instanceof HTMLElement &&
    field === e.target &&
    field.matches(FIELD)
  )
    field.blur();
}

let on = false;
/** Once is enough: it stays for as long as the app is open. */
export function guardScrolling() {
  if (on) return;
  on = true;
  document.addEventListener("pointerdown", onDown, true);
  document.addEventListener("pointermove", onMove, true);
  document.addEventListener("pointerup", onEnd, true);
  document.addEventListener("pointercancel", onEnd, true);
  document.addEventListener("wheel", onWheel, { capture: true, passive: true });
}
