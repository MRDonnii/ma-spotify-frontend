// Which of a room's versions its speaker plays right now, read from its DSP rather than
// remembered, so it is never claimed wrongly. Claude AI, 2026-12-20.
import type { DSPConfig, DSPIRMetadata } from "@/plugins/api/interfaces";
import { existingEqFilter, ownIrIds } from "../applyEq";
import { hasEq } from "../hasEq";
import type { EqModel } from "../model";
import { withTaste } from "../taste/layer";
import { withTone } from "../tone";
import { composeDsp, soundsSame } from "./chain";
import type { Room, RoomVersion } from "./roomData";

export type ActiveEq =
  /** plays this version, or would if DSP were on */
  | { kind: "version"; id: string; off: boolean }
  /** as before the first measurement */
  | { kind: "before" }
  /** plays no EQ */
  | { kind: "flat" }
  /** plays something that is in no version */
  | { kind: "changed" };

/** What a version plays: its EQ with its own bass and treble, and the taste, on top. */
export const versionModel = (
  v: Pick<RoomVersion, "model" | "tone" | "taste" | "limit">,
): EqModel =>
  withTaste(
    withTone(
      v.model,
      v.tone && { ...v.tone, ...(v.limit ? { limit: v.limit } : {}) },
    ),
    v.taste,
    v.limit,
  );

export function activeEq(
  config: DSPConfig,
  room: Room,
  irs: DSPIRMetadata[],
): ActiveEq {
  const own = ownIrIds(irs);
  const plays = (c: DSPConfig, v: RoomVersion) => {
    const eq = existingEqFilter(versionModel(v), irs);
    return !!eq && soundsSame(c, composeDsp(c, eq, v.chain, own));
  };
  // the newest first: two versions can hold the same EQ
  const versions = [...room.versions].sort((a, b) => b.n - a.n);
  const on = config.enabled && versions.find((v) => plays(config, v));
  if (on) return { kind: "version", id: on.id, off: false };
  if (room.before && soundsSame(config, room.before.config))
    return { kind: "before" };
  if (!config.enabled) {
    const off = versions.find((v) => plays({ ...config, enabled: true }, v));
    if (off) return { kind: "version", id: off.id, off: true };
  }
  return hasEq(config) ? { kind: "changed" } : { kind: "flat" };
}
