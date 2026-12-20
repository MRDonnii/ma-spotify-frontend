// A taste as a layer of its own on top of an EQ: put on, changed and taken off without touching
// what is below it. The preamp follows, so what did not clip before does not clip now.
// Claude AI, 2026-12-20.
import { safePreamp } from "../chain";
import type { EqModel, EqTaste } from "../model";
import { isFlat } from "./curve";

const headroom = (model: EqModel) => safePreamp({ ...model, preamp: 0 });

function swap(from: EqModel, to: EqModel): EqModel {
  const preamp = from.preamp - headroom(from) + headroom(to);
  return { ...to, preamp: Math.round(preamp * 10) / 10 };
}

export function withoutTaste(model: EqModel): EqModel {
  const { taste, ...plain } = model;
  return isFlat(taste) ? plain : swap(model, plain);
}

/** The EQ with a taste in place of the one it had. `limit` is where the speaker stops playing
 *  bass, Hz. */
export function withTaste(
  model: EqModel,
  taste?: EqTaste | null,
  limit?: number,
): EqModel {
  const plain = withoutTaste(model);
  if (!taste || isFlat(taste)) return plain;
  const { bass, treble, warmth } = taste;
  const own = limit ?? taste.limit;
  return swap(plain, {
    ...plain,
    taste: { bass, treble, warmth, ...(own ? { limit: own } : {}) },
  });
}
