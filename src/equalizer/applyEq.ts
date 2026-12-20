// Putting the EQ on speakers through Music Assistant's DSP API: the impulse response when the
// EQ needs one (uploaded once), then each speaker's chain merged and saved. Errors are per
// speaker; the rest carry on. Nothing is ever deleted here: a preset, a speaker that is switched
// off or another user's room may need an impulse response this page cannot see the use of.
// Music Assistant's own list of impulse responses deletes them. Claude AI, 2026-11-22.
import { api } from "@/plugins/api";
import {
  DSPFilterType,
  type DSPConfig,
  type DSPFilter,
  type DSPIRMetadata,
} from "@/plugins/api/interfaces";
import { $t } from "@/plugins/i18n";
import { withoutEvening } from "./evening/layer";
import { buildFir, encodeWav, needsFir, shortHash, toBase64 } from "./fir";
import {
  effectFilters,
  eqFilter,
  eqStatus,
  irName,
  isUserFirName,
  mergeDsp,
  OWN_IR_RE,
  userFirFilter,
  type UserFir,
  type EqStatus,
  type FirRef,
} from "./maDsp";
import type { EqModel } from "./model";
import { sanitizeModel } from "./presets";

const CONCURRENCY = 3;

async function eachLimited<T>(items: T[], task: (item: T) => Promise<void>) {
  let next = 0;
  const worker = async () => {
    while (next < items.length) await task(items[next++]);
  };
  await Promise.all(
    Array.from({ length: Math.min(CONCURRENCY, items.length) }, worker),
  );
}

/** Whether two chains hold the same filters in the same order. Only values both name are
 *  compared, as the server adds its own defaults. */
export function sameChain(a: DSPConfig, b: DSPConfig): boolean {
  const same = (x: unknown, y: unknown): boolean => {
    if (typeof x === "number" && typeof y === "number")
      return Math.abs(x - y) < 0.01;
    if (x && y && typeof x === "object" && typeof y === "object") {
      if (Array.isArray(x) && Array.isArray(y) && x.length !== y.length)
        return false;
      const right = y as Record<string, unknown>;
      return Object.entries(x).every(
        ([k, v]) =>
          v === undefined ||
          v === null ||
          right[k] === undefined ||
          right[k] === null ||
          same(v, right[k]),
      );
    }
    return x === y;
  };
  return (
    a.enabled === b.enabled &&
    same(a.input_gain || 0, b.input_gain || 0) &&
    same(a.output_gain || 0, b.output_gain || 0) &&
    a.filters.length === b.filters.length &&
    a.filters.every((f, i) => f.type === b.filters[i].type) &&
    same(a.filters, b.filters)
  );
}

/** Saves a speaker's DSP and reads it back. When it did not arrive as sent, the one it had is
 *  put back and it fails. */
export async function saveDsp(
  playerId: string,
  next: DSPConfig,
  previous: DSPConfig,
): Promise<void> {
  try {
    await api.saveDSPConfig(playerId, next);
    if (sameChain(next, await api.getDSPConfig(playerId))) return;
  } catch (err) {
    await api.saveDSPConfig(playerId, previous).catch(() => undefined);
    throw err;
  }
  await api.saveDSPConfig(playerId, previous);
  throw new Error($t("equalizer.room.not_kept"));
}

/** A fingerprint of what the impulse response plays (not of names or effects). Taken of the EQ
 *  as it reads once it is saved: the order its settings were made in would count otherwise. */
export function firHash(model: EqModel): string {
  const {
    effects: _fx,
    fir: _userFir,
    room: _room,
    ...sound
  } = sanitizeModel(model);
  return shortHash(
    JSON.stringify({
      ...sound,
      bands: sound.bands.map(({ id: _id, ...b }) => b),
    }),
  );
}

export const ownIrIds = (irs: DSPIRMetadata[]) =>
  new Set(irs.filter((ir) => OWN_IR_RE.test(ir.name)).map((ir) => ir.ir_id));
export const userFirIds = (irs: DSPIRMetadata[]) =>
  new Set(irs.filter((ir) => isUserFirName(ir.name)).map((ir) => ir.ir_id));
export const userFirOf = (model: EqModel, irs: DSPIRMetadata[]): UserFir => ({
  filter: userFirFilter(model),
  ids: userFirIds(irs),
});

/** The impulse response for the EQ: the one already uploaded for it, or a new one. */
export async function ensureFir(
  model: EqModel,
  label: string,
  irs: DSPIRMetadata[],
): Promise<{ ref: FirRef; irs: DSPIRMetadata[] }> {
  const fir = buildFir(model);
  const name = irName(label, firHash(model));
  const found = irs.find((ir) => ir.name === name);
  if (found) return { ref: { irId: found.ir_id, gainDb: fir.gainDb }, irs };
  const ir = await api.uploadDSPIR(name, toBase64(encodeWav(fir)));
  return { ref: { irId: ir.ir_id, gainDb: fir.gainDb }, irs: [...irs, ir] };
}

/** The filters a speaker should have for this EQ (the IR must exist when it needs one). */
export function expectedFilters(model: EqModel, fir?: FirRef) {
  return { eq: eqFilter(model, fir), effects: effectFilters(model) };
}

export interface ApplyResult {
  playerId: string;
  ok: boolean;
  error?: string;
}

/** Puts the EQ on the given speakers; returns one result per speaker. */
export async function applyEq(
  model: EqModel,
  label: string,
  playerIds: string[],
): Promise<ApplyResult[]> {
  let irs = await api.getDSPIRs(true);
  let fir: FirRef | undefined;
  if (needsFir(model)) {
    const ensured = await ensureFir(model, label, irs);
    fir = ensured.ref;
    irs = ensured.irs;
  }
  const own = ownIrIds(irs);
  const { eq, effects } = expectedFilters(model, fir);
  const results: ApplyResult[] = [];
  await eachLimited(playerIds, async (playerId) => {
    try {
      // evening mode is no part of an EQ: the new one is heard as it is
      const now = await api.getDSPConfig(playerId);
      await saveDsp(
        playerId,
        mergeDsp(withoutEvening(now), eq, effects, own, userFirOf(model, irs)),
        now,
      );
      results.push({ playerId, ok: true });
    } catch (err) {
      results.push({
        playerId,
        ok: false,
        error: (err as Error)?.message ?? String(err),
      });
    }
  });
  return results;
}

export interface SpeakerState {
  status: EqStatus;
  config: DSPConfig;
}

/** The filter that plays an EQ, if its impulse response (when it needs one) is uploaded. */
export function existingEqFilter(
  model: EqModel,
  irs: DSPIRMetadata[],
): DSPFilter | null {
  if (!needsFir(model)) return eqFilter(model);
  const own = ownIrIds(irs);
  // the hash is what it plays; the name before it only says who it was made for
  const hash = `#${firHash(model)}`;
  const ir = irs.find((x) => own.has(x.ir_id) && x.name.endsWith(hash));
  return ir
    ? eqFilter(model, { irId: ir.ir_id, gainDb: buildFir(model).gainDb })
    : null;
}

/** Whether a speaker's DSP plays an EQ. */
export function statusOf(
  config: DSPConfig,
  model: EqModel,
  irs: DSPIRMetadata[],
): EqStatus {
  const own = ownIrIds(irs);
  const eq = existingEqFilter(model, irs);
  if (eq)
    return eqStatus(
      config,
      eq,
      effectFilters(model),
      own,
      userFirOf(model, irs),
    );
  return config.filters.some(
    (f) =>
      f.type === DSPFilterType.PARAMETRIC_EQ ||
      (f.type === DSPFilterType.CONVOLUTION && own.has(f.ir_id)),
  )
    ? "differs"
    : "missing";
}

/** Each speaker's DSP chain and whether it plays the EQ. */
export async function speakerStates(
  model: EqModel,
  playerIds: string[],
): Promise<Record<string, SpeakerState>> {
  const irs = await api.getDSPIRs(true);
  const out: Record<string, SpeakerState> = {};
  await eachLimited(playerIds, async (playerId) => {
    try {
      const config = withoutEvening(await api.getDSPConfig(playerId));
      out[playerId] = { status: statusOf(config, model, irs), config };
    } catch {
      // a speaker that does not answer simply has no status
    }
  });
  return out;
}
