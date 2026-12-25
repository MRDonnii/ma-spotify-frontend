// The adjustment in a speaker's DSP: written as a trailing Gain filter right ahead of the
// Safety Limiter (since Music Assistant ≥ 2.12.0b2 deprecated output_gain), while still
// recognising older output_gain adjustments and server-migrated Gain filters.
// Claude AI, 2026-12-20 / updated 2026-12-25.
import {
  DSPFilterType,
  type DSPConfig,
  type DSPFilter,
} from "@/plugins/api/interfaces";
import {
  ensureSafetyLimiter,
  insertBeforeLimiter,
  isDefaultSafetyLimiter,
  trailingGainFilter,
  trailingGainIndex,
} from "../limiter";
import type { AppliedLevel } from "./levelData";

/** the lowest gain the server takes, dB */
const LIMIT = 60;
const round = (v: number) => Math.round(v * 100) / 100 || 0;
const near = (a: number, b: number) => Math.abs(a - b) < 0.05;
const cutGain = (db: number) => Math.max(-LIMIT, round(db));

/** The combined output gain a legacy (pre-GainFilter) adjustment wrote. */
const legacyGainOf = (l: AppliedLevel) => Math.max(-LIMIT, round(l.own + l.db));

type MatchKind = "filter" | "migrated" | "legacy" | null;

function matchKind(config: DSPConfig, l: AppliedLevel): MatchKind {
  if (!l.db) return null;
  const tail = trailingGainFilter(config.filters);
  if (l.filter) {
    return tail && near(tail.gain, cutGain(l.db)) ? "filter" : null;
  }
  if (near(config.output_gain || 0, legacyGainOf(l))) return "legacy";
  if (
    near(config.output_gain || 0, 0) &&
    tail &&
    near(tail.gain, legacyGainOf(l))
  ) {
    return "migrated";
  }
  return null;
}

const matches = (config: DSPConfig, l: AppliedLevel) => {
  if (!l.db) return !l.was?.db || matchKind(config, l.was) === null;
  return matchKind(config, l) !== null;
};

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
  /** the gain was changed by hand since */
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

/** The speaker's own output_gain field, with any legacy output_gain adjustment taken out. */
export function ownGain(config: DSPConfig, applied?: AppliedLevel): number {
  const l = present(config, applied);
  if (!l || !l.db) return config.output_gain || 0;
  const kind = matchKind(config, l);
  if (kind === "legacy") return l.own;
  if (kind === "migrated") return 0;
  return config.output_gain || 0;
}

/** True when no filter other than our trailing level Gain and Safety Limiter is active. */
function silentApartFromLevel(config: DSPConfig, l: AppliedLevel): boolean {
  const idx = l.filter ? trailingGainIndex(config.filters) : -1;
  return !config.filters.some(
    (f, i) => f.enabled && i !== idx && f.type !== DSPFilterType.SAFETY_LIMITER,
  );
}

/** Removes the currently applied level adjustment from `config`, leaving the speaker's own
 *  DSP (including restoring `enabled: false` when DSP was only switched on for the level). */
export function withoutLevel(
  config: DSPConfig,
  applied?: AppliedLevel,
): DSPConfig {
  const l = present(config, applied);
  if (!l?.db) return config;
  const kind = matchKind(config, l);
  if (!kind) return config;

  const filters = [...config.filters];
  let output_gain = config.output_gain || 0;

  if (kind === "filter") {
    const idx = trailingGainIndex(filters);
    if (idx >= 0) filters.splice(idx, 1);
    if (l.addedLimiter && isDefaultSafetyLimiter(filters[filters.length - 1])) {
      filters.pop();
    }
  } else if (kind === "migrated") {
    const idx = trailingGainIndex(filters);
    if (idx >= 0) {
      if (l.own) {
        filters[idx] = {
          type: DSPFilterType.GAIN,
          enabled: true,
          gain: round(l.own),
        };
      } else {
        filters.splice(idx, 1);
      }
    }
  } else if (kind === "legacy") {
    output_gain = l.own;
  }

  const wasOff =
    l.wasOff &&
    config.enabled &&
    !config.input_gain &&
    silentApartFromLevel(config, l)
      ? l.wasOff
      : undefined;

  if (wasOff) {
    return {
      ...config,
      enabled: false,
      input_gain: wasOff.input,
      output_gain: wasOff.output,
      filters: filters.map((f, i) => ({
        ...f,
        enabled: wasOff.on.includes(i),
      })),
    };
  }
  return { ...config, output_gain, filters };
}

/** A speaker's DSP turned down by `db` (0 or less) in place of what it was turned down by, and
 *  what to remember about it. Written as a trailing Gain filter ahead of a Safety Limiter so
 *  both old and new Music Assistant servers apply it. */
export function withLevel(
  config: DSPConfig,
  db: number,
  applied?: AppliedLevel,
): { config: DSPConfig; applied: AppliedLevel } {
  const cut = round(Math.min(0, db));
  const date = new Date().toISOString();
  const base = withoutLevel(config, applied);
  const own = round(base.output_gain || 0);

  if (!cut) {
    return {
      config: { ...base, preset_id: null },
      applied: { db: 0, own, date, filter: true },
    };
  }

  const gainFilter: DSPFilter = {
    type: DSPFilterType.GAIN,
    enabled: true,
    gain: cutGain(cut),
  };

  if (base.enabled) {
    const lim = ensureSafetyLimiter(base.filters);
    const filters = insertBeforeLimiter(lim.filters, gainFilter);
    return {
      config: { ...base, filters, preset_id: null },
      applied: {
        db: cut,
        own,
        date,
        filter: true,
        ...(lim.added ? { addedLimiter: true } : {}),
      },
    };
  }

  const muted = base.filters.map((f) =>
    f.type === DSPFilterType.SAFETY_LIMITER ? f : { ...f, enabled: false },
  );
  const lim = ensureSafetyLimiter(muted);
  const filters = insertBeforeLimiter(lim.filters, gainFilter);
  return {
    config: {
      ...base,
      enabled: true,
      input_gain: 0,
      output_gain: 0,
      preset_id: null,
      filters,
    },
    applied: {
      db: cut,
      own: 0,
      date,
      filter: true,
      ...(lim.added ? { addedLimiter: true } : {}),
      wasOff: {
        on: base.filters.flatMap((f, i) => (f.enabled ? [i] : [])),
        input: base.input_gain || 0,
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
  if (!l.db || !matches(now, l)) {
    if (!old.enabled) return { config: old };
    let filters = old.filters;
    // when the adjustment was taken off (l.db === 0), strip any old level Gain filter kept in `old`
    if (!l.db && !trailingGainFilter(now.filters)) {
      const idx = trailingGainIndex(filters);
      if (idx >= 0 && (filters[idx] as { gain: number }).gain < 0) {
        filters = filters.filter((_, i) => i !== idx);
        if (
          !now.filters.some((f) => f.type === DSPFilterType.SAFETY_LIMITER) &&
          isDefaultSafetyLimiter(filters[filters.length - 1])
        ) {
          filters = filters.slice(0, -1);
        }
      }
    }
    return {
      config: { ...old, filters, output_gain: now.output_gain },
    };
  }
  const cleanOld = withoutLevel(old, l);
  return withLevel(cleanOld, l.db);
}
