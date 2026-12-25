// The equalizer's state: the EQ being edited, the user's presets and the chosen speakers,
// saved as one user preference so it lives on the server - it survives frontend updates and
// is the same on every device the user signs in on. The EQ being edited is a draft until the user
// saves it. (MA's DSP presets can only hold MA's own
// filter values, not band slopes, GraphicEQ, speaker placement or names of presets in this
// EQ, so they are not used for this.) Claude AI, 2026-11-22.
import {
  refreshCurrentUser,
  setUserPreferences,
} from "@/composables/userPreferences";
import { $t } from "@/plugins/i18n";
import { store } from "@/plugins/store";
import { useDebounceFn } from "@vueuse/core";
import { computed, ref, shallowRef, watch } from "vue";
import { toast } from "vue-sonner";
import { cloneModel, defaultModel, type EqModel } from "./model";
import { sanitizeModel } from "./presets";
import { asText } from "./stored";

export const EQ_PREFERENCE_KEY = "equalizer";
/** The presets once more, where the first version of this page does not write: left open on
 *  another device it puts back the presets it knew when it was opened, without the rest. */
const PRESETS_COPY_KEY = "equalizer_presets";
/** Not there after that version has saved. */
const FORMAT = 2;
const SAVE_DELAY_MS = 800;
const RETRY_MS = 5000;
const RETRY_MAX_MS = 60_000;

export interface EqState {
  current: EqModel;
  presetName: string | null;
  presets: Record<string, EqModel>;
  /** chosen speakers; null = all */
  speakers: string[] | null;
  /** room measurements from before they had a preference of their own (rooms/useRooms.ts),
   *  carried along untouched */
  measurements?: unknown;
  /** only as it is stored */
  v?: number;
}

const stored = () =>
  store.currentUser?.preferences?.[EQ_PREFERENCE_KEY] as
    Partial<EqState> | undefined;

const cleanPresets = (raw: unknown): Record<string, EqModel> =>
  Object.fromEntries(
    Object.entries(raw ?? {}).map(([name, m]) => [name, sanitizeModel(m)]),
  );
/** A preset as the first version keeps it. */
function asFirstVersion(model: EqModel) {
  const { tone: _tone, taste: _taste, room: _room, ...known } = model;
  return asText(known);
}
/** The saved presets, with what the first version lost of them. One that was deleted there comes
 *  back too: it looks the same. */
function readPresets(raw?: Partial<EqState>): Record<string, EqModel> {
  const presets = cleanPresets(raw?.presets);
  if (raw?.v) return presets;
  const copy = cleanPresets(store.currentUser?.preferences?.[PRESETS_COPY_KEY]);
  for (const [name, model] of Object.entries(copy))
    if (
      !(name in presets) ||
      asFirstVersion(model) === asFirstVersion(presets[name])
    )
      presets[name] = model;
  return presets;
}

function readState(): EqState {
  const raw = stored();
  const presets = readPresets(raw);
  return {
    current: raw?.current ? sanitizeModel(raw.current) : defaultModel(),
    presetName:
      raw?.presetName && raw.presetName in presets ? raw.presetName : null,
    presets,
    speakers: Array.isArray(raw?.speakers) ? raw.speakers : null,
    ...(raw?.measurements ? { measurements: raw.measurements } : {}),
  };
}

/** My presets, plus what changed elsewhere since I last saved (`base`), where I changed
 *  nothing myself. */
export function mergePresets<T>(
  base: Record<string, T>,
  mine: Record<string, T>,
  theirs: Record<string, T>,
): Record<string, T> {
  const out = { ...mine };
  for (const name of new Set([...Object.keys(base), ...Object.keys(theirs)])) {
    if (asText(mine[name]) !== asText(base[name])) continue;
    if (name in theirs) out[name] = theirs[name];
    else delete out[name];
  }
  return out;
}

/** What I changed since I last saved (`base`), and for the rest what is saved now. */
export function mergeState(
  base: EqState,
  mine: EqState,
  theirs: EqState,
): EqState {
  const changed = (...keys: (keyof EqState)[]) =>
    keys.some((key) => asText(mine[key]) !== asText(base[key]));
  const presets = mergePresets(base.presets, mine.presets, theirs.presets);
  // the EQ and the name of the preset it came from belong together
  const eq = changed("current", "presetName") ? mine : theirs;
  return {
    current: eq.current,
    presetName:
      eq.presetName && eq.presetName in presets ? eq.presetName : null,
    presets,
    speakers: (changed("speakers") ? mine : theirs).speakers,
    // only ever written by an older app
    measurements: theirs.measurements,
  };
}

const state = ref<EqState>(readState());
let loadedFor: string | undefined;

type Eq = Pick<EqState, "current" | "presetName">;
const copyOf = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const eqOf = ({ current, presetName }: Eq): Eq => ({ current, presetName });
const normalizedEq = ({ current, presetName }: Eq): Eq => ({
  presetName,
  current: current.autoBalance
    ? current
    : (() => {
        const { autoBalance: _ab, ...rest } = current;
        return rest;
      })(),
});
const sameEq = (a: Eq, b: Eq) =>
  asText(normalizedEq(a)) === asText(normalizedEq(b));

/** What is on the server, so loading it does not write it straight back. */
const saved = shallowRef<EqState>(copyOf(state.value));
/** the EQ the user asked to save, until the server has it */
let wanted: Eq | null = null;
/** The EQ in the editor is not the saved one. It is never saved by itself: scrolling past, or
 *  trying something out, must not change anything. */
const unsaved = computed(() => !sameEq(state.value, saved.value));
/** What is to be saved: everything but an EQ nobody asked to save. */
const mine = (): EqState => ({
  ...state.value,
  ...eqOf(wanted ?? saved.value),
});
const dirty = () => asText(mine()) !== asText(saved.value);

/** Takes over what differs, but not over an EQ being edited (`from` is the EQ the editor holds
 *  when it is not). The rest is left alone: a new EQ object would clear the editor's undo
 *  history. */
function adopt(merged: EqState, from: Eq) {
  const next = sameEq(state.value, from)
    ? merged
    : { ...merged, ...eqOf(state.value) };
  const now: EqState = { ...state.value };
  const take = <K extends keyof EqState>(key: K) => {
    if (asText(now[key]) !== asText(next[key])) state.value[key] = next[key];
  };
  (Object.keys({ ...now, ...next }) as (keyof EqState)[]).forEach(take);
}

async function save(fresh: boolean): Promise<boolean> {
  if (!dirty()) return true;
  const owner = loadedFor;
  if (store.currentUser?.user_id !== owner) return false;
  if (fresh && !(await refreshCurrentUser())) return false;
  // another account's EQ is on the page now
  if (loadedFor !== owner) return true;
  const asked = wanted;
  const own = mine();
  const merged = mergeState(saved.value, own, readState());
  const next = copyOf(merged);
  adopt(copyOf(merged), own);
  const ok = await setUserPreferences(
    {
      // with whatever a newer app keeps there too
      [EQ_PREFERENCE_KEY]: { v: FORMAT, ...stored(), ...next },
      [PRESETS_COPY_KEY]: next.presets,
    },
    { suppressGlobalError: true },
  );
  // until the server has it, `saved` stays: the next merge would otherwise take a preset
  // that never arrived for one that was deleted elsewhere
  if (ok && loadedFor === owner) {
    saved.value = next;
    if (wanted === asked) wanted = null;
  }
  return ok;
}

let queue: Promise<unknown> = Promise.resolve();
let failures = 0;
let retry: ReturnType<typeof setTimeout> | undefined;

/** Saves what has changed, one save at a time, and says whether the server has it. When not,
 *  the user is told once and it is tried again. `fresh` reads what is saved now first. */
function saveNow(fresh = true): Promise<boolean> {
  const turn = queue.then(async () => {
    const ok = await save(fresh).catch(() => false);
    clearTimeout(retry);
    if (ok) {
      failures = 0;
      return true;
    }
    if (!failures && store.currentUser) toast.error($t("equalizer.save_retry"));
    retry = setTimeout(
      () => void saveNow(),
      Math.min(RETRY_MAX_MS, RETRY_MS * 2 ** failures++),
    );
    return false;
  });
  queue = turn;
  return turn;
}

const persist = useDebounceFn(() => saveNow(), SAVE_DELAY_MS);

/** Shared EQ state for the Equalizer page and the per-speaker editor. */
export function useEqualizer() {
  const userId = store.currentUser?.user_id;
  if (userId !== loadedFor) {
    loadedFor = userId;
    state.value = readState();
    saved.value = copyOf(state.value);
    wanted = null;
  }

  /** The EQ in the editor becomes the saved one. */
  const saveCurrent = () => {
    wanted = copyOf(eqOf(state.value));
    return saveNow();
  };
  /** Back to the saved EQ, cancelling any failed pending EQ save as well. */
  const discard = () => {
    wanted = null;
    Object.assign(state.value, copyOf(eqOf(saved.value)));
    if (!dirty()) {
      clearTimeout(retry);
      failures = 0;
    }
  };
  /** The saved EQ follows when its preset gets another name, or none. */
  const presetNow = (from: string, to: string | null) => {
    if (state.value.presetName === from) state.value.presetName = to;
    const eq = wanted ?? eqOf(saved.value);
    if (eq.presetName === from) wanted = { ...eq, presetName: to };
  };

  /** Replaces the EQ being edited (the editor's undo history starts over). */
  const setCurrent = (model: EqModel, presetName: string | null = null) => {
    state.value.current = cloneModel(model);
    state.value.presetName = presetName;
  };

  // these say whether the server has it
  const savePreset = (name: string) => {
    state.value.presets = {
      ...state.value.presets,
      [name]: cloneModel(state.value.current),
    };
    state.value.presetName = name;
    return saveCurrent();
  };
  const deletePreset = (name: string) => {
    const next = { ...state.value.presets };
    delete next[name];
    state.value.presets = next;
    presetNow(name, null);
    return saveNow();
  };
  const renamePreset = (from: string, to: string) => {
    state.value.presets = Object.fromEntries(
      Object.entries(state.value.presets).map(([k, v]) => [
        k === from ? to : k,
        v,
      ]),
    );
    presetNow(from, to);
    return saveNow();
  };

  return {
    state,
    current: computed(() => state.value.current),
    unsaved,
    setCurrent,
    saveCurrent,
    discard,
    savePreset,
    deletePreset,
    renamePreset,
    saveNow,
  };
}

watch(state, () => void persist(), { deep: true });
// What another device or page saves is followed, unless something here waits to be saved: the
// two are then merged by that save.
watch(stored, () => {
  if (store.currentUser?.user_id !== loadedFor || dirty()) return;
  const next = readState();
  adopt(next, saved.value);
  saved.value = copyOf(next);
});
// something to be saved just before the page closes or the phone locks: there is no time to read first
const flush = () => {
  if (dirty()) void saveNow(false);
};
window.addEventListener("pagehide", flush);
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") flush();
});
