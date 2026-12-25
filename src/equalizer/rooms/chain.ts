// The filters a version plays besides its EQ, and putting the two into a speaker's DSP. A
// version made from a measurement has none: it was measured without them. Claude AI, 2026-12-20.
import {
  DSPFilterType,
  type DSPConfig,
  type DSPFilter,
} from "@/plugins/api/interfaces";
import { sameChain } from "../applyEq";
import { ensureSafetyLimiter } from "../limiter";
import { eqSlot } from "../maDsp";

/** Level and protection only: no part of a version, and left as they are on the speaker. */
const NEUTRAL = new Set<DSPFilterType>([
  DSPFilterType.SAFETY_LIMITER,
  DSPFilterType.GAIN,
]);
const shapes = (f: DSPFilter) => !NEUTRAL.has(f.type);

/** The other filters that shape the sound, before and after the EQ. */
export interface EqChain {
  before: DSPFilter[];
  after: DSPFilter[];
}
export const NO_CHAIN: EqChain = { before: [], after: [] };

/** What plays around the EQ in a speaker's DSP. */
export function chainOf(config: DSPConfig, ownIrs: Set<string>): EqChain {
  const slot = eqSlot(config, ownIrs);
  const at = slot[0] ?? 0;
  const others = (keep: (i: number) => boolean) =>
    config.filters.filter(
      (f, i) => keep(i) && !slot.includes(i) && f.enabled && shapes(f),
    );
  return { before: others((i) => i < at), after: others((i) => i >= at) };
}

/** A speaker's DSP with this EQ and these filters around it. Nothing of the speaker's own is
 *  thrown away: what the version does not play is switched off, and stays where it was. */
export function composeDsp(
  config: DSPConfig,
  eq: DSPFilter,
  chain: EqChain,
  ownIrs: Set<string>,
): DSPConfig {
  const slot = eqSlot(config, ownIrs);
  const at = slot[0] ?? 0;
  const played = [...chain.before, ...chain.after];
  const rest = (from: number, to: number) =>
    config.filters.slice(from, to).flatMap((f, i) => {
      if (slot.includes(from + i)) return [];
      if (!shapes(f)) return [f];
      // the version brings its own setting of this filter
      return played.some((p) => p.type === f.type)
        ? []
        : [{ ...f, enabled: false }];
    });
  const filters = ensureSafetyLimiter([
    ...rest(0, at),
    ...chain.before,
    eq,
    ...chain.after,
    ...rest(at, config.filters.length),
  ]).filters;
  return {
    ...config,
    enabled: true,
    preset_id: null,
    filters,
  };
}

/** The speaker measured as it is: every filter that shapes the sound switched off. */
export const bareDsp = (config: DSPConfig): DSPConfig => ({
  ...config,
  filters: config.filters.map((f) =>
    f.enabled && shapes(f) ? { ...f, enabled: false } : f,
  ),
});
export const isBare = (config: DSPConfig) =>
  !config.enabled || !config.filters.some((f) => f.enabled && shapes(f));

/** Whether two settings sound the same, level and protection aside. */
export function soundsSame(a: DSPConfig, b: DSPConfig): boolean {
  const sound = (c: DSPConfig): DSPConfig => ({
    enabled: true,
    input_gain: 0,
    output_gain: 0,
    filters: c.enabled ? c.filters.filter((f) => f.enabled && shapes(f)) : [],
  });
  return sameChain(sound(a), sound(b));
}
