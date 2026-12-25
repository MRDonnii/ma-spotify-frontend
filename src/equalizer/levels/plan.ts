// How much each speaker is turned down so that all of them sound equally loud. The quietest
// one sets the level and nothing is ever turned up. Claude AI, 2026-12-20.
import type { DSPConfig } from "@/plugins/api/interfaces";
import { withoutLevel } from "./gain";
import { dspLevel, loudness } from "./loudness";
import type { AppliedLevel, LevelCheck } from "./levelData";

/** The most a speaker is turned down. A weak one that would need more stays behind. */
export const MAX_CUT_DB = 8;
/** From here a speaker that stays behind is heard as the quieter one. */
export const BEHIND_DB = 1;
const STEP = 0.5;
const rounded = (v: number) => Math.round(v / STEP) * STEP || 0;

export interface PlannedRoom {
  /** how much louder than the quietest room it plays without any adjustment, dB */
  above: number;
  /** what it should be turned down by, 0 or less */
  db: number;
  /** how much quieter than the others it will still be, dB */
  behind: number;
}
export interface LevelPlan {
  rooms: Record<string, PlannedRoom>;
  /** the rooms too weak for the others to wait for */
  weak: string[];
  /** the biggest cut, and what it would be without the weak rooms, dB */
  biggest: number;
  withoutWeak: number;
}

/** A plan from the loudness of each room. One room alone has nothing to match. */
export function planLevels(loud: Record<string, number>): LevelPlan | null {
  const ids = Object.keys(loud);
  if (ids.length < 2) return null;
  const levels = Object.values(loud);
  const low = Math.min(...levels);
  const top = Math.max(...levels);
  const target = Math.max(low, top - MAX_CUT_DB);
  const rooms: Record<string, PlannedRoom> = {};
  for (const id of ids)
    rooms[id] = {
      above: Math.round((loud[id] - low) * 10) / 10,
      db: Math.max(-MAX_CUT_DB, Math.min(0, rounded(target - loud[id]))),
      behind: Math.max(0, Math.round((target - loud[id]) * 10) / 10),
    };
  const weak = ids.filter((id) => rooms[id].behind >= BEHIND_DB);
  const strong = ids.filter((id) => !weak.includes(id)).map((id) => loud[id]);
  return {
    rooms,
    weak,
    biggest: -Math.min(...ids.map((id) => rooms[id].db)),
    withoutWeak: rounded(
      Math.min(MAX_CUT_DB, Math.max(...strong) - Math.min(...strong)),
    ),
  };
}

/** The loudness of a room with the EQ its speaker has now, without the adjustment itself
 *  (`own` is its output gain without it). Null when the speaker has got a filter since whose
 *  effect is not known: then only a new check tells. */
export function loudnessNow(
  check: LevelCheck,
  config: DSPConfig,
  own: number,
  applied?: AppliedLevel,
): number | null {
  const stripped = applied ? withoutLevel(config, applied) : config;
  const now = dspLevel({ ...stripped, output_gain: own });
  if (now.unknown !== check.unknown) return null;
  return loudness(check.db.map((v, i) => v + now.db[i]));
}
