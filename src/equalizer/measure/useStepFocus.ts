// Keeps the keyboard and the screen reader where the measuring dialog is. Claude AI, 2026-12-20.
import { nextTick, watch, type Ref } from "vue";

/** A new `step` starts at its heading ([data-eq-heading], or the dialog's title). A button that
 *  was switched off while it worked loses the focus: the main button has it afterwards. */
export function useStepFocus(
  open: Ref<boolean>,
  step: Ref<string>,
  busy: Ref<boolean>,
) {
  watch([open, step, busy], async ([isOpen, now], [wasOpen, before]) => {
    // the dialog itself takes the focus when it opens
    if (!isOpen || !wasOpen) return;
    await nextTick();
    const dialog = document.querySelector<HTMLElement>(".eq-measure");
    if (!dialog) return;
    if (now !== before) {
      const heading =
        dialog.querySelector<HTMLElement>("[data-eq-heading]") ??
        dialog.querySelector<HTMLElement>('[data-slot="dialog-title"]');
      if (heading) heading.tabIndex = -1;
      heading?.focus();
      return;
    }
    const at = document.activeElement;
    const lost = at === dialog || !dialog.contains(at);
    if (!busy.value && lost)
      dialog.querySelector<HTMLElement>("button.eq-big")?.focus();
  });
}
