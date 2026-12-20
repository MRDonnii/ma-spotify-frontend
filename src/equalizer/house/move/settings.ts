// The form for moving the music by motion, kept in the user preference equalizer_move so it is
// the same on every device, and the automation made from it. Claude AI, 2026-12-20.
import {
  refreshCurrentUser,
  setUserPreference,
} from "@/composables/userPreferences";
import { $t } from "@/plugins/i18n";
import { store } from "@/plugins/store";
import { ref, watch } from "vue";
import { toast } from "vue-sonner";

export const MOVE_PREFERENCE_KEY = "equalizer_move";
export const MOVE_FORMAT = 1;
/** Where the guide says the blueprint is put. */
export const MOVE_BLUEPRINT_PATH = "music_assistant/move-music-here.yaml";
export const EMPTY_RANGE = { min: 1, max: 60 } as const;
export const GAP_RANGE = { min: 0, max: 120 } as const;

export interface MoveSettings {
  /** the Music Assistant player of the room, only for the automation's name */
  room: string | null;
  /** minutes the old room must have been empty */
  emptyMinutes: number;
  /** no moves from … to … (HH:MM) */
  quietFrom: string;
  quietTo: string;
  /** minutes between two moves at least */
  gapMinutes: number;
  [key: string]: unknown;
}

export const DEFAULT_MOVE: MoveSettings = {
  room: null,
  emptyMinutes: 5,
  quietFrom: "22:00",
  quietTo: "07:00",
  gapMinutes: 10,
};

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const isObject = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === "object" && !Array.isArray(v);
const whole = (
  v: unknown,
  range: { min: number; max: number },
  fallback: number,
) =>
  typeof v === "number" && Number.isFinite(v)
    ? Math.round(Math.min(range.max, Math.max(range.min, v)))
    : fallback;
const time = (v: unknown, fallback: string) =>
  typeof v === "string" && TIME.test(v) ? v : fallback;

/** What is saved, made safe; unknown fields are kept. */
export function readMove(stored: unknown): MoveSettings {
  const raw = isObject(stored) ? stored : {};
  const { v: _format, ...rest } = raw;
  return {
    ...rest,
    room: typeof raw.room === "string" && raw.room ? raw.room : null,
    emptyMinutes: whole(
      raw.emptyMinutes,
      EMPTY_RANGE,
      DEFAULT_MOVE.emptyMinutes,
    ),
    quietFrom: time(raw.quietFrom, DEFAULT_MOVE.quietFrom),
    quietTo: time(raw.quietTo, DEFAULT_MOVE.quietTo),
    gapMinutes: whole(raw.gapMinutes, GAP_RANGE, DEFAULT_MOVE.gapMinutes),
  };
}

const stored = () => store.currentUser?.preferences?.[MOVE_PREFERENCE_KEY];
export const moveSettings = ref<MoveSettings>(readMove(stored()));
watch([() => store.currentUser?.user_id, stored], () => {
  moveSettings.value = readMove(stored());
});

let queue: Promise<unknown> = Promise.resolve();
/** Saves a change to what the server has now. Says whether it was saved. */
export function updateMove(
  change: (s: MoveSettings) => MoveSettings,
): Promise<boolean> {
  const turn = queue.then(async () => {
    let ok = false;
    try {
      if (await refreshCurrentUser()) {
        const next = readMove(change(readMove(stored())));
        ok = await setUserPreference(
          MOVE_PREFERENCE_KEY,
          { ...next, v: MOVE_FORMAT },
          { suppressGlobalError: true },
        );
        moveSettings.value = readMove(stored());
      }
    } catch {
      ok = false;
    }
    if (!ok) toast.error($t("equalizer.house.move.save_failed"));
    return ok;
  });
  queue = turn;
  return turn;
}

const text = (v: string) => JSON.stringify(v);

/** An automation to paste into Home Assistant's YAML editor. The entities are picked there,
 *  as their names are not known here. */
export function moveAutomationYaml(s: MoveSettings, alias: string): string {
  return `alias: ${text(alias)}
use_blueprint:
  path: ${MOVE_BLUEPRINT_PATH}
  input:
    motion_sensors:
      - binary_sensor.CHANGE_ME
    room_player: media_player.CHANGE_ME
    source_players:
      - media_player.CHANGE_ME
      - media_player.CHANGE_ME
    empty_minutes: ${s.emptyMinutes}
    quiet_from: "${s.quietFrom}:00"
    quiet_to: "${s.quietTo}:00"
    gap_minutes: ${s.gapMinutes}
    enabled_switch: input_boolean.CHANGE_ME
`;
}
