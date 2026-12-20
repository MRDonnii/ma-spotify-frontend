// Where a taste goes in a room, and in a correction made from a measurement.
// Claude AI, 2026-12-20.
import {
  DSPFilterType,
  type ParametricEQFilter,
} from "@/plugins/api/interfaces";
import { ownIrIds } from "../applyEq";
import { totalResponse } from "../biquad";
import { engineModel } from "../chain";
import { fromParametricEq } from "../maDsp";
import { RESPONSE_FREQS } from "../measure/analysis";
import type { FitResult } from "../measure/autofit";
import { emptyModel, type EqModel, type EqTaste } from "../model";
import type { RoomDsp } from "../rooms/applyRoom";
import { tasteWords } from "./curve";

/** The EQ a taste is laid on when no saved version plays: the speaker's own, or none. Null when
 *  what it plays cannot be read back as an EQ, so it would be lost. `measured`: it comes from
 *  a measurement of this room. */
export function eqUnder(
  { config, irs }: RoomDsp,
  measured: string | false,
): EqModel | null {
  const own = ownIrIds(irs);
  const on = config.enabled ? config.filters.filter((f) => f.enabled) : [];
  if (on.some((f) => f.type === DSPFilterType.CONVOLUTION && own.has(f.ir_id)))
    return null;
  const eq = on.find(
    (f): f is ParametricEQFilter => f.type === DSPFilterType.PARAMETRIC_EQ,
  );
  if (!eq?.bands.length) return emptyModel();
  return { ...fromParametricEq(eq), ...(measured ? { room: measured } : {}) };
}

/** A correction with a taste on top: the room is corrected to the usual room curve and the
 *  taste comes after it, whole, also where a correction may not reach. */
export function fitWithTaste(
  fit: FitResult,
  taste: EqTaste,
  limit?: number,
): FitResult {
  const tone = totalResponse(
    engineModel({ ...emptyModel(), taste: { ...taste, limit } }),
    RESPONSE_FREQS,
    "L",
  );
  const add = (db: number[]) => db.map((v, i) => v + tone[i]);
  return { ...fit, target: add(fit.target), predicted: add(fit.predicted) };
}

type Say = (key: string, args?: string[]) => string;
/** "a little more bass, and a touch less treble" */
export function sayTaste(taste: EqTaste, say: Say): string {
  const parts = tasteWords(taste).map(({ word, amount }) =>
    say(`equalizer.taste.word.${word}`, [
      say(`equalizer.taste.amount.${amount}`),
    ]),
  );
  const last = parts.pop() ?? say("equalizer.taste.word.none");
  return parts.length
    ? say("equalizer.taste.and", [parts.join(", "), last])
    : last;
}
