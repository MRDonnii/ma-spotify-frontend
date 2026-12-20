// "Bass" and "Treble" on top of a room's correction: the user's taste, kept apart from what was
// measured, so a new measurement does not take it away. Claude AI, 2026-12-20.
import { safePreamp } from "./chain";
import type { EqModel, EqTone } from "./model";

export const TONE_MAX_DB = 6;

const hasTone = (t?: EqTone) => !!t && (t.bass !== 0 || t.treble !== 0);
const headroom = (model: EqModel) => safePreamp({ ...model, preamp: 0 });
const round = (v: number) => Math.round(v * 10) / 10;

/** The EQ without its tone, and the preamp back where it was. */
export function withoutTone(model: EqModel): EqModel {
  const { tone, ...plain } = model;
  if (!hasTone(tone)) return plain;
  return {
    ...plain,
    preamp: round(model.preamp - headroom(model) + headroom(plain)),
  };
}

/** The EQ with a tone (in place of the one it had). The preamp goes down by what the tone
 *  lifts, so what did not clip before does not clip now. */
export function withTone(model: EqModel, tone?: EqTone): EqModel {
  const plain = withoutTone(model);
  if (!hasTone(tone)) return plain;
  const next: EqModel = { ...plain, tone };
  return {
    ...next,
    preamp: round(plain.preamp - headroom(plain) + headroom(next)),
  };
}
