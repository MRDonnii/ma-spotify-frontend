// Putting an EQ on one room's speaker, and the way back. Claude AI, 2026-12-20.
import { api } from "@/plugins/api";
import {
  DSPFilterType,
  type DSPConfig,
  type DSPFilter,
  type DSPIRMetadata,
} from "@/plugins/api/interfaces";
import {
  ensureFir,
  existingEqFilter,
  ownIrIds,
  saveDsp,
  userFirOf,
} from "../applyEq";
import { withoutEvening } from "../evening/layer";
import { saveAtLevel } from "../levels/useLevels";
import { effectFilters, eqFilter, fromParametricEq, mergeDsp } from "../maDsp";
import { emptyModel, type EqModel } from "../model";
import type { ActiveEq } from "./activeVersion";
import { chainOf, composeDsp, type EqChain } from "./chain";
import type { Room } from "./roomData";

export interface RoomDsp {
  config: DSPConfig;
  irs: DSPIRMetadata[];
}
/** A speaker's normal DSP: evening mode lies on top of it and is no part of a room's EQ. */
export async function readRoomDsp(playerId: string): Promise<RoomDsp> {
  const [config, irs] = await Promise.all([
    api.getDSPConfig(playerId),
    api.getDSPIRs(true),
  ]);
  return { config: withoutEvening(config), irs };
}

/** The room with the speaker's present DSP kept as "before the first measurement", once. */
export const keepBefore = (room: Room, config: DSPConfig): Room =>
  room.before
    ? room
    : {
        ...room,
        before: {
          date: new Date().toISOString(),
          config: withoutEvening(config),
        },
      };

/** An EQ made from a measurement belongs to the room it was measured in. */
export const belongsElsewhere = (model: EqModel, playerId: string) =>
  !!model.room && model.room !== playerId;

/** What the speaker would play with an EQ made by hand: the filters around it as they are,
 *  and the effects the EQ manages. */
export function chainWith(
  { config, irs }: RoomDsp,
  model: EqModel,
  eq: DSPFilter = eqFilter(emptyModel()),
): EqChain {
  const own = ownIrIds(irs);
  return chainOf(
    mergeDsp(config, eq, effectFilters(model), own, userFirOf(model, irs)),
    own,
  );
}

/** A speaker's DSP as a version can hold it. Nothing is known of an EQ that plays as an impulse
 *  response but the filter itself, so that is kept as one of the filters around a flat EQ. */
export function playedBy(config: DSPConfig): {
  model: EqModel;
  chain: EqChain;
} {
  const peq = config.filters.find(
    (f) => f.type === DSPFilterType.PARAMETRIC_EQ,
  );
  return {
    model: peq?.enabled ? fromParametricEq(peq) : emptyModel(),
    chain: chainOf(config, new Set()),
  };
}

/** Puts an EQ and the filters around it on one speaker. Fails when the speaker did not take
 *  it; it then has what it had. */
export async function putOn(
  playerId: string,
  model: EqModel,
  chain: EqChain,
  label: string,
): Promise<void> {
  if (belongsElsewhere(model, playerId))
    throw new Error("this EQ was measured in another room");
  const [now, irs] = await Promise.all([
    api.getDSPConfig(playerId),
    api.getDSPIRs(true),
  ]);
  const on = { ...model, enabled: true };
  let eq = existingEqFilter(on, irs);
  let known = irs;
  if (!eq) {
    const fir = await ensureFir(on, label, irs);
    eq = eqFilter(on, fir.ref);
    known = fir.irs;
  }
  const next = composeDsp(withoutEvening(now), eq, chain, ownIrIds(known));
  await saveDsp(playerId, next, now);
}

/** Back to exactly what the speaker had before its first measurement. */
export async function putBackBefore(playerId: string, room: Room) {
  if (!room.before) return;
  // how loud it plays next to the other rooms is not part of any EQ
  await saveAtLevel(
    playerId,
    room.before.config,
    await api.getDSPConfig(playerId),
  );
}

/** Whether what a speaker plays comes (or may come) from a measurement of its room. A version
 *  made by hand, or the sound from before, does not; something changed by hand may. */
export function measuredHere(active: ActiveEq, room: Room) {
  if (!room.versions.some((v) => v.model.room)) return false;
  if (active.kind === "version")
    return !!room.versions.find((v) => v.id === active.id)?.model.room;
  return active.kind === "changed";
}
