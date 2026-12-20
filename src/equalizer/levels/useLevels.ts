// The loudness checks and adjustments, in a user preference of their own, and putting an
// adjustment on speakers. Claude AI, 2026-12-20.
import {
  refreshCurrentUser,
  updateUserPreferences,
} from "@/composables/userPreferences";
import { api } from "@/plugins/api";
import type { DSPConfig } from "@/plugins/api/interfaces";
import { $t } from "@/plugins/i18n";
import { store } from "@/plugins/store";
import { ref, watch } from "vue";
import { toast } from "vue-sonner";
import { sameChain, saveDsp } from "../applyEq";
import { mapNormal, withoutEvening } from "../evening/layer";
import { hasPendingDsp, restorePendingDsp } from "../measure/session";
import { keepLevel, levelState, ownGain, present, withLevel } from "./gain";
import {
  packLevels,
  readLevels,
  type AppliedLevel,
  type LevelsState,
} from "./levelData";

export const LEVELS_PREFERENCE_KEY = "equalizer_levels";

const stored = () => store.currentUser?.preferences?.[LEVELS_PREFERENCE_KEY];
const state = ref<LevelsState>(readLevels(stored()));
// the app keeps the user up to date, so this follows what other devices save
watch([() => store.currentUser?.user_id, stored], () => {
  state.value = readLevels(stored());
});

/** Changes what is saved, from what the server has now. Says whether it was saved; `quiet`
 *  leaves it at that. */
async function update(
  change: (state: LevelsState) => LevelsState,
  quiet = false,
): Promise<boolean> {
  let ok = false;
  try {
    ok =
      (await refreshCurrentUser()) &&
      (await updateUserPreferences(
        (current) => ({
          ...current,
          [LEVELS_PREFERENCE_KEY]: packLevels(
            change(readLevels(current[LEVELS_PREFERENCE_KEY])),
          ),
        }),
        { suppressGlobalError: true },
      ));
  } catch {
    // told below
  }
  if (ok) state.value = readLevels(stored());
  else if (!quiet) toast.error($t("equalizer.levels.save_failed"));
  return ok;
}

/** What each speaker is turned down by, as the server has it: an adjustment another page has
 *  made since would be taken for the speaker's own gain, and be put on twice. */
async function freshApplied(): Promise<LevelsState["applied"] | null> {
  if (!(await refreshCurrentUser().catch(() => false))) return null;
  return readLevels(stored()).applied;
}

/** What the speaker had, to fall back on until the new adjustment is known to have arrived. */
function before(now: DSPConfig, old?: AppliedLevel): AppliedLevel {
  const on = ["on", "dsp_off"].includes(levelState(now, old));
  const { was: _was, ...was } = (on && present(now, old)) || {
    db: 0,
    own: ownGain(now, old),
    date: "",
  };
  return was;
}

const remember = (applied: Record<string, AppliedLevel>, quiet = false) =>
  update((s) => ({ ...s, applied: { ...s.applied, ...applied } }), quiet);
/** It arrived, so nothing to fall back on is needed. Not worth a word when it fails: which of
 *  the two a speaker has is seen from its gain. */
const settled = async (applied: Record<string, AppliedLevel>) => {
  if (Object.keys(applied).length) await remember(applied, true);
};

/** Puts a speaker's DSP from before back on it, like saveDsp. An adjustment of the loudness
 *  stays on, as it belongs to the speaker and not to one EQ. */
export async function saveAtLevel(
  playerId: string,
  old: DSPConfig,
  now: DSPConfig,
): Promise<void> {
  const known = ((await freshApplied()) ?? state.value.applied)[playerId];
  const normal = withoutEvening(now);
  const { config, applied } = keepLevel(old, normal, known);
  if (
    applied &&
    !(await remember({
      [playerId]: { ...applied, was: before(normal, known) },
    }))
  )
    throw new Error($t("equalizer.levels.save_failed"));
  await saveDsp(playerId, config, now);
  if (applied) await settled({ [playerId]: applied });
}

/** Turns speakers down by this much (0 takes the adjustment off again). What it does is saved
 *  before the speaker is changed, together with what it had, so it can always be taken off,
 *  also when the page is closed halfway. Says which did not take it. */
async function setLevels(wanted: Record<string, number>): Promise<string[]> {
  // a DSP held by an unfinished measurement goes back first, or it would undo this later
  if (hasPendingDsp()) await restorePendingDsp();
  if (hasPendingDsp()) throw new Error($t("equalizer.measure.still_held"));
  const known = await freshApplied();
  if (!known) throw new Error($t("equalizer.levels.save_failed"));
  const failed: string[] = [];
  const todo: {
    id: string;
    now: DSPConfig;
    next: DSPConfig;
    applied: AppliedLevel;
  }[] = [];
  for (const [id, db] of Object.entries(wanted)) {
    try {
      const now = await api.getDSPConfig(id);
      let applied: AppliedLevel | undefined;
      // evening mode lies on top and stays as it is
      const next = mapNormal(now, (normal) => {
        const level = withLevel(normal, db, known[id]);
        applied = level.applied;
        return level.config;
      });
      if (applied) todo.push({ id, now, next, applied });
    } catch {
      failed.push(id);
    }
  }
  if (!todo.length) return failed;
  const saved = await remember(
    Object.fromEntries(
      todo.map((t) => [
        t.id,
        { ...t.applied, was: before(withoutEvening(t.now), known[t.id]) },
      ]),
    ),
  );
  if (!saved) return [...failed, ...todo.map((t) => t.id)];
  const arrived: Record<string, AppliedLevel> = {};
  for (const t of todo) {
    try {
      // an unchanged speaker is not interrupted
      if (!sameChain(t.next, t.now)) await saveDsp(t.id, t.next, t.now);
      arrived[t.id] = t.applied;
    } catch {
      failed.push(t.id);
    }
  }
  await settled(arrived);
  return failed;
}

export function useLevels() {
  return { state, update, setLevels };
}
