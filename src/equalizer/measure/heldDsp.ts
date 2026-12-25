// A speaker's DSP while something else is put on it for a moment (a measurement, an A/B test):
// what it had is kept in this browser until it is back, also when the tab is closed. It is only
// put back over what was put on for that moment, never over a setting chosen since.
// Claude AI, 2026-12-20.
import { api } from "@/plugins/api";
import { ApiCommandError } from "@/plugins/api/errors";
import { DSPFilterType, type DSPConfig } from "@/plugins/api/interfaces";
import { $t } from "@/plugins/i18n";
import { toast } from "vue-sonner";
import { sameChain } from "../applyEq";
import {
  isEvening,
  soundOf,
  withEvening,
  withoutEvening,
} from "../evening/layer";
import {
  ensureSafetyLimiter,
  insertBeforeLimiter,
  isDefaultSafetyLimiter,
  trailingGainFilter,
  trailingGainIndex,
} from "../limiter";
import { isBare } from "../rooms/chain";
import { PENDING_KEY } from "./pendingKey";

const LOCK = "sp-eq-dsp";
/** A holder that does not say what it puts on the speaker is trusted this long. */
const UNNAMED_MS = 60 * 60_000;

interface Held {
  playerId: string;
  config: DSPConfig;
  at?: number;
  /** what was put on the speaker meanwhile */
  temporary?: DSPConfig[];
}

/** Puts the original back exactly. `changed` names what is put on the speaker meanwhile. */
export interface HeldDsp {
  (): Promise<void>;
  changed(config: DSPConfig): void;
}

// ---------- one page at a time ----------
let unlock: (() => void) | null = null;
/** Held until `letGo`, or until the tab is closed. Without https there is no such lock. */
function claim() {
  letGo();
  const held = new Promise<void>((resolve) => (unlock = resolve));
  void navigator.locks?.request(LOCK, () => held).catch(() => undefined);
}
function letGo() {
  unlock?.();
  unlock = null;
}
/** Runs `task` unless this page or another tab is in the middle of something. */
async function ifFree<T>(task: () => Promise<T>): Promise<T | null> {
  if (unlock) return null;
  if (!navigator.locks) return task();
  return navigator.locks.request(LOCK, { ifAvailable: true }, (lock) =>
    lock ? task() : null,
  );
}

// ---------- keeping and putting back ----------
const write = (held: Held) =>
  localStorage.setItem(PENDING_KEY, JSON.stringify(held));
const forget = () => localStorage.removeItem(PENDING_KEY);

function read(): Held | null {
  try {
    const held = JSON.parse(localStorage.getItem(PENDING_KEY) ?? "null");
    if (held?.playerId && Array.isArray(held.config?.filters)) return held;
  } catch {
    // unreadable: of no use
  }
  forget();
  return null;
}

/** Whether the speaker still plays what was put on it, by a holder that did not say what. */
function isTemporary(held: Held, now: DSPConfig): boolean {
  // the first version said nothing more, and only switched the DSP off: filters changed since
  // are the user's
  if (!held.at)
    return (
      isBare(now) &&
      (!now.filters.length ||
        sameChain({ ...held.config, enabled: false }, now))
    );
  return isBare(now) || Date.now() - held.at < UNNAMED_MS;
}

/** Strips an extra trailing Gain filter (and an extra default Safety Limiter) that `now` has
 *  on top of `ref`, returning the stripped config and what was added. */
function diffLevelTail(
  now: DSPConfig,
  ref: DSPConfig,
): { stripped: DSPConfig; gainDb: number | null; addedLimiter: boolean } {
  const filters = [...now.filters];
  let addedLimiter = false;
  if (
    isDefaultSafetyLimiter(filters[filters.length - 1]) &&
    !isDefaultSafetyLimiter(ref.filters[ref.filters.length - 1])
  ) {
    filters.pop();
    addedLimiter = true;
  }
  let gainDb: number | null = null;
  const nowIdx = trailingGainIndex(filters);
  const refTail = trailingGainFilter(ref.filters);
  if (
    nowIdx >= 0 &&
    (!refTail ||
      Math.abs((filters[nowIdx] as { gain: number }).gain - refTail.gain) >=
        0.05)
  ) {
    gainDb = (filters[nowIdx] as { gain: number }).gain - (refTail?.gain ?? 0);
    if (refTail) {
      filters[nowIdx] = refTail;
    } else {
      filters.splice(nowIdx, 1);
    }
  } else if (refTail && nowIdx < 0) {
    gainDb = -refTail.gain;
    filters.push(refTail);
  }
  return { stripped: { ...now, filters }, gainDb, addedLimiter };
}

/** What to put back over `now`; null when the speaker has another sound by now. Evening mode
 *  and the loudness are set by other devices too, on top of what was put on it for a moment:
 *  that change is kept, and the speaker's own filters still come back. */
function wayBack(held: Held, now: DSPConfig): DSPConfig | null {
  const { config, temporary } = held;
  if (!temporary?.length) return isTemporary(held, now) ? config : null;
  const evening = isEvening(now);
  if (!evening && temporary.some((t) => sameChain(t, now))) return config;
  const normal = withoutEvening(now);
  let matched:
    | { under: DSPConfig; gainDb: number | null; addedLimiter: boolean }
    | undefined;
  for (const t of temporary.map(withoutEvening)) {
    const diff = diffLevelTail(normal, t);
    if (
      sameChain({ ...t, output_gain: 0 }, { ...diff.stripped, output_gain: 0 })
    ) {
      matched = {
        under: t,
        gainDb: diff.gainDb,
        addedLimiter: diff.addedLimiter,
      };
      break;
    }
  }
  if (!matched) return null;
  const turned = (normal.output_gain || 0) - (matched.under.output_gain || 0);
  const own = withoutEvening(config);
  let filters = [...own.filters];
  if (matched.addedLimiter) {
    filters = ensureSafetyLimiter(filters).filters;
  }
  if (matched.gainDb !== null && Math.abs(matched.gainDb) >= 0.05) {
    const idx = trailingGainIndex(filters);
    if (idx >= 0 && matched.under.filters.some((f) => f.type === "gain")) {
      const nextGain =
        Math.round(
          (((filters[idx] as { gain: number }).gain || 0) + matched.gainDb) *
            100,
        ) / 100;
      if (nextGain) {
        filters[idx] = { ...filters[idx], gain: nextGain } as never;
      } else {
        filters.splice(idx, 1);
      }
    } else {
      filters = insertBeforeLimiter(filters, {
        type: "gain" as never,
        enabled: true,
        gain: Math.round(matched.gainDb * 100) / 100,
      });
    }
  }
  const next: DSPConfig = {
    ...own,
    filters,
    preset_id: null,
    output_gain: Math.round(((own.output_gain || 0) + turned) * 100) / 100,
  };
  const levelChanged =
    Boolean(turned) ||
    (matched.gainDb !== null && Math.abs(matched.gainDb) >= 0.05);
  // only its loudness was set: evening mode was not what changed
  const sound = evening ? soundOf(now) : levelChanged ? soundOf(config) : null;
  return sound ? withEvening(next, sound) : next;
}

/** Puts it back if it is still missing. Throws, and keeps it, when the server is not reached. */
async function putBack(held: Held): Promise<boolean> {
  try {
    const back = wayBack(held, await api.getDSPConfig(held.playerId));
    if (!back) {
      forget();
      return false;
    }
    await api.saveDSPConfig(held.playerId, back);
  } catch (err) {
    if (!(err instanceof ApiCommandError)) throw err;
    // refused: it would be every time, and stand in the way of everything else
    await saveWhatIsLeft(held).catch(() =>
      toast.error($t("equalizer.measure.restore_failed")),
    );
  }
  forget();
  return true;
}

/** Without the impulse responses that are gone from the server. */
async function saveWhatIsLeft({ playerId, config }: Held) {
  const known = new Set((await api.getDSPIRs(true)).map((ir) => ir.ir_id));
  const filters = config.filters.filter(
    (f) =>
      f.type !== DSPFilterType.CONVOLUTION || !f.ir_id || known.has(f.ir_id),
  );
  if (filters.length === config.filters.length) throw new Error("refused");
  await api.saveDSPConfig(playerId, { ...config, filters });
}

/** Keeps a speaker's DSP while `temporary` is put on it. */
export function holdDsp(
  playerId: string,
  config: DSPConfig,
  temporary?: DSPConfig,
): HeldDsp {
  const held: Held = {
    playerId,
    config,
    at: Date.now(),
    ...(temporary ? { temporary: [temporary] } : {}),
  };
  if (temporary) claim();
  write(held);
  const back = async () => {
    try {
      if (held.temporary) await putBack(held);
      else {
        await api.saveDSPConfig(playerId, config);
        forget();
      }
    } finally {
      letGo();
    }
  };
  return Object.assign(back, {
    changed(next: DSPConfig) {
      held.temporary = [...(held.temporary ?? []), next].slice(-4);
      write(held);
    },
  });
}

/** Lets another visit put it back: this page closes. */
export const letGoDsp = () => letGo();
/** A speaker whose DSP still waits to be put back. */
export const hasPendingDsp = () => !!localStorage.getItem(PENDING_KEY);
/** Forgets the copy: the speaker already plays its own DSP again. */
export function clearPendingDsp() {
  forget();
  letGo();
}

let restoring: Promise<string | null> | null = null;
/** Tries again what could not be put back, as the connection was gone. Not where another tab
 *  could not be seen to be in the middle of something. */
export async function retryPendingDsp(): Promise<void> {
  if (hasPendingDsp() && navigator.locks) await restorePendingDsp();
}
/** A DSP switched off by something that never finished: puts it back. Returns the speaker when
 *  it was. One that is in use in another tab is left alone. */
export function restorePendingDsp(): Promise<string | null> {
  restoring ??= ifFree(async () => {
    const held = read();
    try {
      return held && (await putBack(held)) ? held.playerId : null;
    } catch {
      return null;
    }
  }).finally(() => (restoring = null));
  return restoring;
}
