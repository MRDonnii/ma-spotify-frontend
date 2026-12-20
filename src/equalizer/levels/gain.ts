// The adjustment in a speaker's DSP: part of its output gain, the last step of the chain. The
// EQ and its headroom sit in the filters before it, so neither touches the other.
// Claude AI, 2026-12-20.
import type { DSPConfig } from "@/plugins/api/interfaces";
import type { AppliedLevel } from "./levelData";

/** the lowest output gain the server takes, dB */
const LIMIT = 60;
const round = (v: number) => Math.round(v * 100) / 100 || 0;
const near = (a: number, b: number) => Math.abs(a - b) < 0.05;

/** The output gain an adjustment gives. */
const gainOf = (l: AppliedLevel) => Math.max(-LIMIT, round(l.own + l.db));
const matches = (config: DSPConfig, l: AppliedLevel) =>
  near(config.output_gain || 0, gainOf(l));

/** The adjustment a speaker really has: the one that was saved or, when that never reached the
 *  speaker (a closed tab, a lost connection), the one before it. */
export function present(
  config: DSPConfig,
  applied?: AppliedLevel,
): AppliedLevel | undefined {
  if (applied?.was && !matches(config, applied) && matches(config, applied.was))
    return applied.was;
  return applied;
}

export type LevelState =
  /** not turned down */
  | "none"
  /** turned down, and it plays */
  | "on"
  /** turned down, but the speaker's DSP is off */
  | "dsp_off"
  /** the output gain was changed by hand since */
  | "changed";

export function levelState(
  config: DSPConfig,
  applied?: AppliedLevel,
): LevelState {
  const l = present(config, applied);
  if (!l?.db) return "none";
  if (!matches(config, l)) return "changed";
  return config.enabled ? "on" : "dsp_off";
}

/** The speaker's own output gain, the adjustment taken out. One changed by hand is all its
 *  own. */
export function ownGain(config: DSPConfig, applied?: AppliedLevel): number {
  const l = present(config, applied);
  return l && matches(config, l) ? l.own : config.output_gain || 0;
}

const silent = (config: DSPConfig) => !config.filters.some((f) => f.enabled);

/** A speaker's DSP turned down by `db` (0 or less) in place of what it was turned down by, and
 *  what to remember about it. A DSP that was off is switched on for it with its filters and
 *  gains off, so nothing else is heard, and goes back to how it was with 0. */
export function withLevel(
  config: DSPConfig,
  db: number,
  applied?: AppliedLevel,
): { config: DSPConfig; applied: AppliedLevel } {
  const l = present(config, applied);
  const cut = round(Math.min(0, db));
  const own = round(ownGain(config, l));
  const date = new Date().toISOString();
  // still as it was left when the DSP was switched on for this
  const wasOff =
    l?.wasOff &&
    matches(config, l) &&
    config.enabled &&
    !config.input_gain &&
    silent(config)
      ? l.wasOff
      : undefined;
  if (wasOff && !cut)
    return {
      config: {
        ...config,
        enabled: false,
        input_gain: wasOff.input,
        output_gain: wasOff.output,
        preset_id: null,
        filters: config.filters.map((f, i) =>
          wasOff.on.includes(i) ? { ...f, enabled: true } : f,
        ),
      },
      applied: { db: 0, own: wasOff.output, date },
    };
  if (config.enabled || !cut) {
    const next = { db: cut, own, date, ...(wasOff ? { wasOff } : {}) };
    return {
      config: { ...config, output_gain: gainOf(next), preset_id: null },
      applied: next,
    };
  }
  return {
    config: {
      ...config,
      enabled: true,
      input_gain: 0,
      output_gain: cut,
      preset_id: null,
      filters: config.filters.map((f) => ({ ...f, enabled: false })),
    },
    applied: {
      db: cut,
      own: 0,
      date,
      wasOff: {
        on: config.filters.flatMap((f, i) => (f.enabled ? [i] : [])),
        input: config.input_gain || 0,
        output: own,
      },
    },
  };
}

/** A DSP from before (`old`) to put back on a speaker that has `now`: the sound of the old one
 *  at the loudness of the present one, and what to remember about it when that changes.
 *  Without a word about this speaker in `applied` it is put back untouched. */
export function keepLevel(
  old: DSPConfig,
  now: DSPConfig,
  applied?: AppliedLevel,
): { config: DSPConfig; applied?: AppliedLevel } {
  const l = present(now, applied);
  if (!l) return { config: old };
  if (!l.db || !matches(now, l))
    return {
      // the gains of a DSP that is off are not heard
      config: old.enabled ? { ...old, output_gain: now.output_gain } : old,
    };
  if (!old.enabled) return withLevel(old, l.db);
  return withLevel({ ...old, output_gain: l.own }, l.db, {
    ...l,
    db: 0,
    was: undefined,
  });
}
