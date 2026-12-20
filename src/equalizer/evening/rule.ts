// The one volume rule, as numbers: the room's limit always applies, and evening mode can only
// set a lower one. Pure functions. Claude AI, 2026-12-20.
import { MAX_VOLUME_RANGE } from "./layer";

/** The highest evening limit that can be chosen for a speaker with this room limit. */
export const eveningTop = (roomLimit: number): number =>
  Math.max(MAX_VOLUME_RANGE.min, Math.min(MAX_VOLUME_RANGE.max, roomLimit));

/** An evening limit, never above the room's. */
export const capEvening = (value: number, roomLimit: number): number =>
  Math.min(value, eveningTop(roomLimit));

/** The limit that applies: the room's, or the evening's while it is lower. */
export const limitNow = (roomLimit: number, evening: number | null): number =>
  evening === null ? roomLimit : Math.min(roomLimit, evening);
