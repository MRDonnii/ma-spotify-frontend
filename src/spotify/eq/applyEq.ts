// Putting the EQ on speakers through Music Assistant's DSP API: the impulse response when the
// EQ needs one (uploaded once, our old ones cleaned up), then each speaker's chain merged and
// saved. Errors are per speaker; the rest carry on. Claude AI, 2026-11-22.
import { api } from "@/plugins/api";
import {
  DSPFilterType,
  type DSPConfig,
  type DSPFilter,
  type DSPIRMetadata,
} from "@/plugins/api/interfaces";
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

/** A fingerprint of what the impulse response plays (not of names or effects). */
export function firHash(model: EqModel): string {
  const { effects: _fx, fir: _userFir, ...sound } = model;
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
const userFirOf = (model: EqModel, irs: DSPIRMetadata[]): UserFir => ({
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
      const config = await api.getDSPConfig(playerId);
      await api.saveDSPConfig(
        playerId,
        mergeDsp(config, eq, effects, own, userFirOf(model, irs)),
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
  await removeUnusedIrs([fir?.irId, model.fir?.irId]);
  return results;
}

/** Deletes our impulse responses that no speaker or DSP preset uses any more. */
export async function removeUnusedIrs(
  keep: (string | undefined)[] = [],
): Promise<number> {
  const irs = await api.getDSPIRs(true);
  const own = [...ownIrIds(irs), ...userFirIds(irs)].filter(
    (id) => !keep.includes(id),
  );
  if (!own.length) return 0;
  const used = new Set<string>();
  const collect = (config: DSPConfig) => {
    for (const f of config.filters)
      if (f.type === DSPFilterType.CONVOLUTION) used.add(f.ir_id);
  };
  await eachLimited(Object.keys(api.players), async (playerId) => {
    collect(await api.getDSPConfig(playerId));
  });
  for (const preset of await api.getDSPPresets(true)) collect(preset.config);
  let removed = 0;
  for (const id of own) {
    if (used.has(id)) continue;
    await api.removeDSPIR(id);
    removed++;
  }
  return removed;
}

export interface SpeakerState {
  status: EqStatus;
  config: DSPConfig;
}

/** Each speaker's DSP chain and whether it plays the EQ. */
export async function speakerStates(
  model: EqModel,
  label: string,
  playerIds: string[],
): Promise<Record<string, SpeakerState>> {
  const irs = await api.getDSPIRs(true);
  const own = ownIrIds(irs);
  let eq: DSPFilter | null = null;
  if (needsFir(model)) {
    const ir = irs.find((x) => x.name === irName(label, firHash(model)));
    if (ir)
      eq = eqFilter(model, { irId: ir.ir_id, gainDb: buildFir(model).gainDb });
  } else {
    eq = eqFilter(model);
  }
  const effects = effectFilters(model);
  const out: Record<string, SpeakerState> = {};
  await eachLimited(playerIds, async (playerId) => {
    try {
      const config = await api.getDSPConfig(playerId);
      const status: EqStatus = eq
        ? eqStatus(config, eq, effects, own, userFirOf(model, irs))
        : own.size &&
            config.filters.some(
              (f) => f.type === DSPFilterType.CONVOLUTION && own.has(f.ir_id),
            )
          ? "differs"
          : config.filters.some((f) => f.type === DSPFilterType.PARAMETRIC_EQ)
            ? "differs"
            : "missing";
      out[playerId] = { status, config };
    } catch {
      // a speaker that does not answer simply has no status
    }
  });
  return out;
}
