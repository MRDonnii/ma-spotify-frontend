// The equalizer's state: the EQ being edited, the user's presets and the chosen speakers,
// saved as one user preference so it lives on the server - it survives frontend updates and
// is the same on every device the user signs in on. (MA's DSP presets can only hold MA's own
// filter values, not band slopes, GraphicEQ, speaker placement or names of presets in this
// EQ, so they are not used for this.) Claude AI, 2026-11-22.
import { setUserPreference } from "@/composables/userPreferences";
import { store } from "@/plugins/store";
import { useDebounceFn } from "@vueuse/core";
import { computed, ref, watch } from "vue";
import { cloneModel, defaultModel, type EqModel } from "./model";
import { sanitizeModel } from "./presets";

export const EQ_PREFERENCE_KEY = "equalizer";
const SAVE_DELAY_MS = 800;

export interface EqState {
  current: EqModel;
  presetName: string | null;
  presets: Record<string, EqModel>;
  /** chosen speakers; null = all */
  speakers: string[] | null;
  /** the last room measurement per speaker */
  measurements: Record<string, StoredMeasurement>;
}

/** A room measurement, smoothed: dB on RESPONSE_FREQS (speaker and room, without its DSP). */
export interface StoredMeasurement {
  date: string;
  positions: number;
  db: number[];
}

const MEASUREMENT_POINTS = 240;
function cleanMeasurements(raw: unknown): Record<string, StoredMeasurement> {
  const out: Record<string, StoredMeasurement> = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [id, m] of Object.entries(
    raw as Record<string, Partial<StoredMeasurement>>,
  )) {
    if (!Array.isArray(m?.db) || m.db.length !== MEASUREMENT_POINTS) continue;
    if (!m.db.every((v) => Number.isFinite(v))) continue;
    out[id] = {
      date: String(m.date ?? ""),
      positions: Number(m.positions) || 1,
      db: m.db.map((v) => Math.round(Number(v) * 10) / 10),
    };
  }
  return out;
}

function readState(): EqState {
  const raw = store.currentUser?.preferences?.[EQ_PREFERENCE_KEY] as
    Partial<EqState> | undefined;
  const presets: Record<string, EqModel> = {};
  for (const [name, model] of Object.entries(raw?.presets ?? {})) {
    presets[name] = sanitizeModel(model);
  }
  return {
    current: raw?.current ? sanitizeModel(raw.current) : defaultModel(),
    presetName:
      raw?.presetName && raw.presetName in presets ? raw.presetName : null,
    presets,
    speakers: Array.isArray(raw?.speakers) ? raw.speakers : null,
    measurements: cleanMeasurements(raw?.measurements),
  };
}

const state = ref<EqState>(readState());
let loadedFor: string | undefined;

/** What is on the server, so loading it does not write it straight back. */
let savedJson = JSON.stringify(state.value);

const persist = useDebounceFn(async () => {
  const json = JSON.stringify(state.value);
  if (json === savedJson) return;
  savedJson = json;
  await setUserPreference(EQ_PREFERENCE_KEY, JSON.parse(json) as EqState);
}, SAVE_DELAY_MS);

/** Shared EQ state for the Equalizer page and the per-speaker editor. */
export function useEqualizer() {
  const userId = store.currentUser?.user_id;
  if (userId !== loadedFor) {
    loadedFor = userId;
    state.value = readState();
    savedJson = JSON.stringify(state.value);
  }

  /** Replaces the EQ being edited (the editor's undo history starts over). */
  const setCurrent = (model: EqModel, presetName: string | null = null) => {
    state.value.current = cloneModel(model);
    state.value.presetName = presetName;
  };

  const saveMeasurement = (playerId: string, m: StoredMeasurement) => {
    state.value.measurements = {
      ...state.value.measurements,
      [playerId]: { ...m, db: m.db.map((v) => Math.round(v * 10) / 10) },
    };
  };

  const savePreset = (name: string) => {
    state.value.presets = {
      ...state.value.presets,
      [name]: cloneModel(state.value.current),
    };
    state.value.presetName = name;
  };
  const deletePreset = (name: string) => {
    const next = { ...state.value.presets };
    delete next[name];
    state.value.presets = next;
    if (state.value.presetName === name) state.value.presetName = null;
  };
  const renamePreset = (from: string, to: string) => {
    state.value.presets = Object.fromEntries(
      Object.entries(state.value.presets).map(([k, v]) => [
        k === from ? to : k,
        v,
      ]),
    );
    if (state.value.presetName === from) state.value.presetName = to;
  };

  return {
    state,
    current: computed(() => state.value.current),
    saveMeasurement,
    setCurrent,
    savePreset,
    deletePreset,
    renamePreset,
  };
}

watch(state, () => void persist(), { deep: true });
