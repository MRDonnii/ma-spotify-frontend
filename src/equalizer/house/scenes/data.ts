// Room scenes as they are saved in the user preference equalizer_scenes: which rooms play, how
// loud, with which room version and what. Fields this app does not know are kept, so a newer
// app's additions survive a save here. Claude AI, 2026-12-20.
import { MediaType } from "@/plugins/api/interfaces";

export const SCENES_PREFERENCE_KEY = "equalizer_scenes";
export const SCENES_FORMAT = 1;
export const VOLUME_RANGE = { min: 0, max: 100 } as const;
export const MAX_NAME = 60;

export interface SceneRoom {
  playerId: string;
  /** 0-100; null leaves the volume as it is */
  volume: number | null;
  /** a room version's id (rooms/roomData.ts); null leaves the sound as it is */
  version: string | null;
  [key: string]: unknown;
}

export interface SceneSource {
  uri: string;
  name: string;
  mediaType: MediaType;
  [key: string]: unknown;
}

export interface Scene {
  id: string;
  name: string;
  rooms: SceneRoom[];
  /** play in sync as one group, led by the first room */
  together: boolean;
  /** null keeps what plays */
  source: SceneSource | null;
  shuffle: boolean;
  /** stop the rooms that play and are not in the scene */
  stopOthers: boolean;
  [key: string]: unknown;
}

export interface ScenesState {
  scenes: Scene[];
  /** DSP presets made for Home Assistant, by presetKey() */
  presets: Record<string, string>;
  [key: string]: unknown;
}

export const presetKey = (playerId: string, versionId: string) =>
  `${playerId}:${versionId}`;

const isObject = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === "object" && !Array.isArray(v);
const text = (v: unknown, fallback = "") =>
  typeof v === "string" ? v : fallback;
const bool = (v: unknown) => v === true;
const volume = (v: unknown): number | null =>
  typeof v === "number" && Number.isFinite(v)
    ? Math.round(Math.min(VOLUME_RANGE.max, Math.max(VOLUME_RANGE.min, v)))
    : null;
const MEDIA_TYPES = new Set<string>(Object.values(MediaType));

function readRoom(raw: unknown): SceneRoom | null {
  if (!isObject(raw) || typeof raw.playerId !== "string" || !raw.playerId)
    return null;
  return {
    ...raw,
    playerId: raw.playerId,
    volume: volume(raw.volume),
    version:
      typeof raw.version === "string" && raw.version ? raw.version : null,
  };
}

function readSource(raw: unknown): SceneSource | null {
  if (!isObject(raw) || typeof raw.uri !== "string" || !raw.uri) return null;
  const type = text(raw.mediaType);
  return {
    ...raw,
    uri: raw.uri,
    name: text(raw.name, raw.uri),
    mediaType: (MEDIA_TYPES.has(type) ? type : MediaType.UNKNOWN) as MediaType,
  };
}

function readScene(raw: unknown): Scene | null {
  if (!isObject(raw) || typeof raw.id !== "string" || !raw.id) return null;
  const seen = new Set<string>();
  const rooms = (Array.isArray(raw.rooms) ? raw.rooms : [])
    .map(readRoom)
    .filter((r): r is SceneRoom => {
      if (!r || seen.has(r.playerId)) return false;
      seen.add(r.playerId);
      return true;
    });
  return {
    ...raw,
    id: raw.id,
    name: text(raw.name).slice(0, MAX_NAME),
    rooms,
    together: bool(raw.together),
    source: readSource(raw.source),
    shuffle: bool(raw.shuffle),
    stopOthers: bool(raw.stopOthers),
  };
}

/** What is saved, made safe to use: anything broken is left out, unknown fields are kept. */
export function readScenes(stored: unknown): ScenesState {
  const raw = isObject(stored) ? stored : {};
  const { v: _format, ...rest } = raw;
  const presets: Record<string, string> = {};
  if (isObject(raw.presets))
    for (const [k, v] of Object.entries(raw.presets))
      if (typeof v === "string" && v) presets[k] = v;
  return {
    ...rest,
    scenes: (Array.isArray(raw.scenes) ? raw.scenes : [])
      .map(readScene)
      .filter((s): s is Scene => !!s),
    presets,
  };
}

/** What is written to the preference. */
export const packScenes = (state: ScenesState): Record<string, unknown> => ({
  ...state,
  v: SCENES_FORMAT,
});

/** Saved by a newer app with a format this one does not know. */
export const fromNewerApp = (stored: unknown) =>
  isObject(stored) && typeof stored.v === "number" && stored.v > SCENES_FORMAT;

export const newSceneId = () =>
  `scene-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

export const emptyScene = (name = ""): Scene => ({
  id: newSceneId(),
  name,
  rooms: [],
  together: false,
  source: null,
  shuffle: false,
  stopOthers: false,
});

/** Presets no scene uses any more. */
export function unusedPresets(state: ScenesState): string[] {
  const used = new Set(
    state.scenes.flatMap((s) =>
      s.rooms.flatMap((r) =>
        r.version ? [presetKey(r.playerId, r.version)] : [],
      ),
    ),
  );
  return Object.keys(state.presets).filter((k) => !used.has(k));
}
