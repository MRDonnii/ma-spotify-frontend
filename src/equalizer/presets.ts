// Presets, "Lyder det forkert?" moves, preset files and AutoEQ lookup of the equalizer.
// Ported from the user's own desktop EQ (Claude AI, 2026-11-22).
import { safePreamp } from "./chain";
import {
  DEFAULT_EFFECTS,
  EQ_BAND_TYPES,
  type EqDynamicsMode,
  type EqEffects,
  newBand,
  onEar,
  type EqBand,
  type EqBandType,
  type EqModel,
  type GraphicPoint,
} from "./model";
import { unknownFields } from "./stored";
import { cleanTaste, sameTaste } from "./taste/curve";

interface PresetBand {
  type: EqBandType;
  freq: number;
  gain: number;
  q: number;
}

const preset = (preamp: number, bands: PresetBand[]): EqModel => ({
  enabled: true,
  preamp,
  bands: bands.map((b) => ({
    ...newBand(b.freq, b.type),
    gain: b.gain,
    q: b.q,
  })),
});

/** Built-in presets; the name and description are equalizer.builtin.<id>(_info). */
export const BUILTIN_PRESETS: Record<string, () => EqModel> = {
  flat: () => preset(0, []),
  bass: () => preset(-4, [{ type: "LSC", freq: 105, gain: 4, q: 0.7 }]),
  speech: () =>
    preset(-2, [
      { type: "HP", freq: 80, gain: 0, q: 0.707 },
      { type: "PK", freq: 250, gain: -2, q: 1 },
      { type: "PK", freq: 3000, gain: 2, q: 1 },
    ]),
  less_harsh: () =>
    preset(0, [
      { type: "PK", freq: 6500, gain: -3, q: 2 },
      { type: "HSC", freq: 10000, gain: -2, q: 0.7 },
    ]),
  movies: () =>
    preset(-2.5, [
      { type: "LSC", freq: 80, gain: 1.5, q: 0.7 },
      { type: "PK", freq: 2500, gain: 2.5, q: 1 },
      { type: "PK", freq: 6500, gain: -1, q: 2 },
    ]),
  music: () =>
    preset(-3, [
      { type: "LSC", freq: 90, gain: 2.5, q: 0.7 },
      { type: "PK", freq: 2500, gain: -1, q: 1 },
      { type: "HSC", freq: 9000, gain: 2, q: 0.7 },
    ]),
  // From an owner's microphone sweeps of a 2018 Tesla Model 3 (premium sound): the bass is already some
  // 15 dB up at 50 Hz, so it only needs a nudge; the body dips at 110-160 Hz and 1.1 kHz sticks out.
  car: () =>
    preset(-2.5, [
      { type: "LSC", freq: 70, gain: 2, q: 0.7 },
      { type: "PK", freq: 140, gain: 2, q: 1.2 },
      { type: "PK", freq: 1150, gain: -2.5, q: 2 },
      { type: "PK", freq: 2500, gain: 1, q: 1 },
      { type: "HSC", freq: 9000, gain: 2, q: 0.7 },
    ]),
  late_night: () =>
    preset(0, [
      { type: "LSC", freq: 120, gain: -4, q: 0.7 },
      { type: "PK", freq: 3000, gain: -2, q: 1.2 },
    ]),
};

export interface SoundFix {
  id: string;
  move: PresetBand;
}

/** "Lyder det forkert?": a problem and one EQ move; the text is equalizer.fix.<id>(_why). */
export const SOUND_FIXES: SoundFix[] = [
  { id: "boomy", move: { type: "LSC", freq: 120, gain: -3, q: 0.7 } },
  { id: "thin", move: { type: "LSC", freq: 100, gain: 3, q: 0.7 } },
  { id: "muddy", move: { type: "PK", freq: 300, gain: -3, q: 1 } },
  { id: "boxy", move: { type: "PK", freq: 600, gain: -2.5, q: 1.2 } },
  { id: "nasal", move: { type: "PK", freq: 1200, gain: -2, q: 1.4 } },
  { id: "harsh", move: { type: "PK", freq: 3200, gain: -3, q: 1.4 } },
  { id: "sibilant", move: { type: "PK", freq: 7000, gain: -3, q: 2 } },
  { id: "dull", move: { type: "HSC", freq: 10000, gain: 3, q: 0.7 } },
  { id: "dialog", move: { type: "PK", freq: 2500, gain: 3, q: 1 } },
];

/** The EQ with one move: a band of the same type within a third of an octave is adjusted (gain
 *  added, limited to ±12 dB); otherwise a new band is added. The input is left unchanged. */
export function fixMove(model: EqModel, move: PresetBand): EqModel {
  const out: EqModel = { ...model, bands: model.bands.map((b) => ({ ...b })) };
  const near = out.bands.find(
    (b) =>
      b.enabled &&
      !b.channel &&
      b.type === move.type &&
      Math.abs(Math.log2(b.freq / move.freq)) <= 1 / 3,
  );
  if (near) {
    near.gain = Math.max(
      -12,
      Math.min(12, Math.round(((near.gain || 0) + move.gain) * 10) / 10),
    );
  } else {
    out.bands.push({
      ...newBand(move.freq, move.type),
      gain: move.gain,
      q: move.q,
    });
  }
  if (!out.autoBalance && move.gain > 0) {
    out.preamp = Math.min(out.preamp || 0, safePreamp(out));
  }
  return out;
}

// ---------- preset names ----------
/** A free name for a copy: "Navn (2)", "Navn (3)" … */
export function copyName(
  presets: Record<string, unknown>,
  name: string,
): string {
  const base = name.replace(/ \(\d+\)$/, "");
  for (let i = 2; ; i++) {
    const n = `${base} (${i})`;
    if (!(n in presets)) return n;
  }
}

/** Why a name cannot be used (an i18n key under equalizer.name_problem), or null. */
export function nameProblem(
  presets: Record<string, unknown>,
  name: string,
  from: string | null = null,
): string | null {
  const n = name.trim();
  if (!n) return "empty";
  if (n.length > 60) return "too_long";
  const clash = Object.keys(presets).find(
    (k) => k.toLowerCase() === n.toLowerCase(),
  );
  if (clash && clash !== from) return "exists";
  return null;
}

const bandKey = (b: EqBand) =>
  [
    b.enabled,
    b.type,
    +b.freq,
    +(b.gain || 0),
    +b.q,
    +(b.slope || 12),
    !!b.lr,
    b.channel || "all",
  ].join("|");

/** True when the EQ no longer matches the preset it was loaded from. */
export function presetModified(
  model: EqModel,
  saved: EqModel | undefined,
): boolean {
  if (!saved) return false;
  if (Math.abs((model.preamp || 0) - (saved.preamp || 0)) > 0.01) return true;
  if (
    JSON.stringify(model.earPreamp ?? {}) !==
    JSON.stringify(saved.earPreamp ?? {})
  )
    return true;
  if (
    JSON.stringify(model.graphic ?? []) !== JSON.stringify(saved.graphic ?? [])
  )
    return true;
  if ((model.loudness ?? 0) !== (saved.loudness ?? 0)) return true;
  if (JSON.stringify(model.tone ?? null) !== JSON.stringify(saved.tone ?? null))
    return true;
  if (!sameTaste(model.taste, saved.taste)) return true;
  if (
    JSON.stringify(model.speakers ?? null) !==
    JSON.stringify(saved.speakers ?? null)
  )
    return true;
  const a = model.bands.map(bandKey);
  const b = saved.bands.map(bandKey);
  return a.length !== b.length || a.some((k, i) => k !== b[i]);
}

// ---------- preset files ----------
export const PRESET_FILE_TYPE = "music-assistant-eq-presets";
const MAX_BANDS = 64;

const validBand = (b: Partial<EqBand> | null | undefined): b is EqBand =>
  !!b &&
  EQ_BAND_TYPES.includes(b.type as EqBandType) &&
  Number.isFinite(Number(b.freq)) &&
  Number(b.freq) >= 10 &&
  Number(b.freq) <= 24000 &&
  Number.isFinite(Number(b.q)) &&
  Number(b.q) > 0;

function cleanModel(raw: Partial<EqModel> | null | undefined): EqModel {
  const bands = (raw?.bands ?? [])
    .filter(validBand)
    .slice(0, MAX_BANDS)
    .map((b) => {
      const cut = b.type === "HP" || b.type === "LP";
      return {
        id: newBand().id,
        enabled: b.enabled !== false,
        type: b.type,
        freq: Number(b.freq),
        gain: Math.max(-30, Math.min(30, Number(b.gain) || 0)),
        q: Number(b.q),
        ...(cut && b.lr === true
          ? {
              lr: true,
              slope: [12, 24, 48].includes(Number(b.slope))
                ? Number(b.slope)
                : 24,
            }
          : cut && [24, 36, 48].includes(Number(b.slope))
            ? { slope: Number(b.slope) }
            : {}),
        ...(b.channel === "L" || b.channel === "R"
          ? { channel: b.channel }
          : {}),
      } satisfies EqBand;
    });
  const graphic = Array.isArray(raw?.graphic)
    ? raw.graphic
        .filter(
          (p): p is GraphicPoint =>
            Array.isArray(p) &&
            Number.isFinite(Number(p[0])) &&
            Number(p[0]) >= 1 &&
            Number(p[0]) <= 48000 &&
            Number.isFinite(Number(p[1])),
        )
        .slice(0, 1000)
        .map(([f, g]): GraphicPoint => [
          Number(f),
          Math.max(-30, Math.min(30, Number(g))),
        ])
        .sort((a, b) => a[0] - b[0])
    : [];
  const out: EqModel = {
    enabled: raw?.enabled !== false,
    preamp: Math.max(-30, Math.min(12, Number(raw?.preamp) || 0)),
    bands,
  };
  if (graphic.length) out.graphic = graphic;
  const ear = raw?.earPreamp;
  if (ear && (Number(ear.L) || Number(ear.R))) {
    out.earPreamp = {
      ...(Number(ear.L) ? { L: Number(ear.L) } : {}),
      ...(Number(ear.R) ? { R: Number(ear.R) } : {}),
    };
  }
  if (Number(raw?.loudness))
    out.loudness = Math.max(0, Math.min(10, Number(raw?.loudness)));
  if (raw?.speakers) {
    const s = raw.speakers;
    out.speakers = {
      distL: Math.max(0, Number(s.distL) || 0),
      distR: Math.max(0, Number(s.distR) || 0),
      invertL: !!s.invertL,
      invertR: !!s.invertR,
    };
  }
  if (raw?.tone && (Number(raw.tone.bass) || Number(raw.tone.treble))) {
    out.tone = {
      bass: clamp(raw.tone.bass, -12, 12, 0),
      treble: clamp(raw.tone.treble, -12, 12, 0),
      ...(Number(raw.tone.limit) > 0 ? { limit: Number(raw.tone.limit) } : {}),
    };
  }
  const taste = cleanTaste(raw?.taste);
  if (taste) out.taste = taste;
  if (raw?.effects) out.effects = cleanEffects(raw.effects);
  if (raw?.autoBalance === true) out.autoBalance = true;
  if (typeof raw?.room === "string" && raw.room) out.room = raw.room;
  if (raw?.fir?.irId) {
    out.fir = {
      irId: String(raw.fir.irId),
      name: String(raw.fir.name ?? "").slice(0, 80),
      gain: clamp(raw.fir.gain, -60, 60, 0),
    };
  }
  return out;
}

const clamp = (v: unknown, lo: number, hi: number, fallback: number) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : fallback;
};

function cleanEffects(raw: Partial<EqEffects>): EqEffects {
  const d = DEFAULT_EFFECTS;
  const dynamics: EqDynamicsMode[] = ["off", "limiter", "compressor", "night"];
  return {
    manage: raw.manage === true,
    crossfeed: {
      enabled: raw.crossfeed?.enabled === true,
      strength: clamp(raw.crossfeed?.strength, 0, 1, d.crossfeed.strength),
      soundstage: clamp(
        raw.crossfeed?.soundstage,
        0,
        1,
        d.crossfeed.soundstage,
      ),
    },
    balance: clamp(raw.balance, -100, 100, 0),
    width: clamp(raw.width, 0, 2, 1),
    dynamics: dynamics.includes(raw.dynamics as EqDynamicsMode)
      ? (raw.dynamics as EqDynamicsMode)
      : "off",
  };
}

/** All presets as one file (to keep, or to give to someone). */
export function exportPresets(presets: Record<string, EqModel>): string {
  const clean = Object.fromEntries(
    Object.entries(presets).map(([name, model]) => {
      const m = cleanModel(model);
      return [
        name,
        { ...m, bands: m.bands.map(({ id: _id, ...rest }) => rest) },
      ];
    }),
  );
  return JSON.stringify(
    { type: PRESET_FILE_TYPE, version: 1, presets: clean },
    null,
    1,
  );
}

/** Whether a text is a preset file of this EQ. */
export function isPresetFile(text: string): boolean {
  try {
    const data = JSON.parse(text.replace(/^﻿/, "")) as { type?: string };
    return data?.type === PRESET_FILE_TYPE;
  } catch {
    return false;
  }
}

/** Presets from such a file, added to the existing ones; a name that exists gets " (2)". */
export function importPresets(
  existing: Record<string, EqModel>,
  text: string,
): { presets: Record<string, EqModel>; added: string[] } {
  const data = JSON.parse(text.replace(/^﻿/, "")) as {
    type?: string;
    presets?: Record<string, Partial<EqModel>>;
  };
  if (data?.type !== PRESET_FILE_TYPE || typeof data.presets !== "object") {
    throw new Error("not a preset file");
  }
  const out = { ...existing };
  const added: string[] = [];
  for (const [name, raw] of Object.entries(data.presets ?? {})) {
    const base = name.trim().slice(0, 60) || "Preset";
    const n = base in out ? copyName(out, base) : base;
    out[n] = cleanModel(raw);
    added.push(n);
  }
  return { presets: out, added };
}

const MODEL_FIELDS: Record<keyof EqModel, true> = {
  enabled: true,
  preamp: true,
  bands: true,
  earPreamp: true,
  graphic: true,
  loudness: true,
  speakers: true,
  tone: true,
  effects: true,
  fir: true,
  room: true,
  autoBalance: true,
  taste: true,
};
/** A model from stored data, repaired where it is broken. */
export const sanitizeModel = (raw: unknown): EqModel => ({
  ...unknownFields<EqModel>(raw, MODEL_FIELDS),
  ...cleanModel(raw as Partial<EqModel>),
});

// ---------- AutoEQ ----------
export const AUTOEQ_RAW =
  "https://raw.githubusercontent.com/jaakkopasanen/AutoEq/master/results";

export interface AutoEqEntry {
  name: string;
  path: string;
  source: string;
}

/** INDEX.md lines look like: - [Name](./source/type/Name%20Encoded) by source on rig */
export function parseAutoEqIndex(md: string): AutoEqEntry[] {
  const out: AutoEqEntry[] = [];
  for (const line of md.split(/\r?\n/)) {
    const m = line.match(/^- \[(.+?)\]\(\.\/(.+?)\)(?: by (.+))?$/);
    if (m) out.push({ name: m[1], path: m[2], source: (m[3] ?? "").trim() });
  }
  return out;
}

export function autoEqUrl(entry: AutoEqEntry): string {
  const folder = entry.path.split("/").pop();
  return `${AUTOEQ_RAW}/${entry.path}/${folder}%20ParametricEQ.txt`;
}

export function searchAutoEq(
  index: AutoEqEntry[],
  query: string,
  limit = 30,
): AutoEqEntry[] {
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!terms.length) return [];
  return index
    .filter((e) => terms.every((t) => e.name.toLowerCase().includes(t)))
    .slice(0, limit);
}

/** A band moved by "Lyder det forkert?" or added by hand plays on both ears unless set. */
export const bandOnBoth = (band: EqBand) =>
  onEar(band, "L") && onEar(band, "R");
