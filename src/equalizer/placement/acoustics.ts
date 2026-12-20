// Simple room acoustics, calculated from the measurements of the room: standing waves along
// each direction, and where the sound off the wall behind a speaker cancels the sound straight
// from it. Estimates: doors, furniture and soft walls move them. Claude AI, 2026-12-20.
import { generalFor } from "./catalogue";
import type { Layout } from "./layout";
import type { Speaker } from "./resolve";

export const SPEED_OF_SOUND = 343;
/** what is worth showing: below this a standing wave is heard on its own */
const MODE_LIMIT_HZ = 200;
const MODES_PER_DIRECTION = 2;
const EAR_CM = 100;
const CM = 100;

export type ModeDirection = "width" | "length" | "height";
/** What a standing wave does where you sit. "silent": below what the speaker can play. */
export type ModeEffect = "boom" | "some" | "missing" | "silent";
export interface RoomMode {
  hz: number;
  direction: ModeDirection;
  n: number;
  effect: ModeEffect;
}

const LOUD = 0.75;
const QUIET = 0.35;
/** a speaker still plays a little below its lowest useful frequency */
const PLAYS_BELOW = 0.85;

export function roomModes(layout: Layout, lowestHz: number | null): RoomMode[] {
  const { room, seat } = layout;
  const directions: [ModeDirection, number | undefined, number][] = [
    ["width", room.width, seat.x],
    ["length", room.length, seat.y],
    ["height", room.height, EAR_CM],
  ];
  return directions
    .flatMap(([direction, size, at]) =>
      size
        ? Array.from({ length: MODES_PER_DIRECTION }, (_, i): RoomMode => {
            const n = i + 1;
            const hz = (n * SPEED_OF_SOUND * CM) / (2 * size);
            const level = Math.abs(Math.cos((n * Math.PI * at) / size));
            const effect =
              lowestHz && hz < lowestHz * PLAYS_BELOW
                ? "silent"
                : level >= LOUD
                  ? "boom"
                  : level <= QUIET
                    ? "missing"
                    : "some";
            return { hz: Math.round(hz), direction, n, effect };
          })
        : [],
    )
    .filter((m) => m.hz <= MODE_LIMIT_HZ)
    .sort((a, b) => a.hz - b.hz);
}

/** Two directions nearly as long as each other boom at the same note. */
export function alikeDirections(
  room: Layout["room"],
): [ModeDirection, ModeDirection] | null {
  const sizes: [ModeDirection, number][] = [
    ["width", room.width],
    ["length", room.length],
    ...(room.height
      ? [["height", room.height] as [ModeDirection, number]]
      : []),
  ];
  for (const [i, [a, sizeA]] of sizes.entries())
    for (const [b, sizeB] of sizes.slice(i + 1))
      if (Math.abs(sizeA - sizeB) / Math.max(sizeA, sizeB) < 0.05)
        return [a, b];
  return null;
}

/** Where the reflection from the wall behind cancels: a quarter wave (c / 4d) for a box. An
 *  open baffle sends the sound backwards upside down, so for that one it is half a wave. */
export function rearCancellation(layout: Layout, s: Speaker): number {
  const spot = layout.speakers[0];
  const open = s.type === "open-baffle";
  // from where the sound starts: the front of the box, or the baffle itself
  const d = Math.max((open ? spot.y : spot.y + s.depth / 2) / CM, 0.05);
  return Math.round(SPEED_OF_SOUND / ((open ? 2 : 4) * d));
}

/** About where an open baffle starts to lose its bass, from how wide it is. */
export function baffleBassHz(widthCm: number): number | null {
  const factor = generalFor("open-baffle").sound.baffleNote?.factor;
  return factor && widthCm > 0 ? Math.round(factor / (widthCm / CM)) : null;
}

// ---------- held against a measurement ----------
export interface Feature {
  hz: number;
  /** above (+) or below (-) its surroundings */
  db: number;
}
const FEATURE_RANGE = [20, 300];
const FEATURE_DB = 3;
const SURROUNDINGS = 2 ** 0.75;
const NEIGHBOURS = 2 ** (1 / 6);

/** The peaks and dips of a measured curve in the bass. */
export function bassFeatures(
  freqs: number[],
  db: number[],
  trusted?: [number, number],
): Feature[] {
  const from = Math.max(FEATURE_RANGE[0], trusted?.[0] ?? 0);
  const to = Math.min(FEATURE_RANGE[1], trusted?.[1] ?? Infinity);
  const within = (f: number, share: number) =>
    db.filter(
      (_, i) => freqs[i] >= Math.max(f / share, from) && freqs[i] <= f * share,
    );
  const out: Feature[] = [];
  freqs.forEach((f, i) => {
    if (f < from || f > to) return;
    const around = within(f, SURROUNDINGS);
    const diff = db[i] - around.reduce((sum, v) => sum + v, 0) / around.length;
    if (Math.abs(diff) < FEATURE_DB) return;
    const near = within(f, NEIGHBOURS);
    if (db[i] !== (diff > 0 ? Math.max(...near) : Math.min(...near))) return;
    const last = out.at(-1);
    // a flat top is one peak
    if (
      last &&
      f / last.hz < NEIGHBOURS &&
      Math.sign(last.db) === Math.sign(diff)
    )
      return;
    out.push({ hz: Math.round(f), db: Math.round(diff * 10) / 10 });
  });
  return out;
}

const MODE_TOLERANCE = 0.08;
const CANCEL_TOLERANCE = 0.15;
const nearest = (list: Feature[], hz: number, tolerance: number) =>
  list
    .filter((f) => Math.abs(f.hz - hz) / hz <= tolerance)
    .sort((a, b) => Math.abs(a.hz - hz) - Math.abs(b.hz - hz))[0] ?? null;

/** The measured peak (or dip, where you sit in the quiet spot) a standing wave explains. */
export const modeInMeasurement = (mode: RoomMode, features: Feature[]) =>
  mode.effect === "silent"
    ? null
    : nearest(
        features.filter((f) =>
          mode.effect === "missing" ? f.db < 0 : f.db > 0,
        ),
        mode.hz,
        MODE_TOLERANCE,
      );
export const cancellationInMeasurement = (hz: number, features: Feature[]) =>
  nearest(
    features.filter((f) => f.db < 0),
    hz,
    CANCEL_TOLERANCE,
  );
