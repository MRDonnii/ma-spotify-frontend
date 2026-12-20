// Every room is checked at the same volume, so a speaker's own volume is changed for a moment
// and put back, also after a closed tab. Claude AI, 2026-12-20.
import { api } from "@/plugins/api";
import { PLAYER_CONTROL_NONE, type Player } from "@/plugins/api/interfaces";
import { $t } from "@/plugins/i18n";
import { PENDING_VOLUME_KEY as PENDING_KEY } from "../measure/pendingKey";

/** Held while a check runs: another tab must not put the volume back in the middle of it. */
const LOCK = "sp-eq-level-volume";
const SETTLE_MS = 1000;
/** A speaker with fewer steps than 100 may round. */
const NEAR = 1;
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Who sets the volume: the speaker, another device (an amplifier over Home Assistant), or
 *  nobody Music Assistant can reach. */
export type VolumeBy = "speaker" | "other" | "nobody";

const OWN = new Set(["native", "fake", "follow_protocol", ""]);
export function volumeBy(
  p: Pick<
    Player,
    "volume_control" | "volume_level" | "output_protocols" | "protocols"
  >,
): VolumeBy {
  const by = p.volume_control ?? "";
  if (by === PLAYER_CONTROL_NONE || p.volume_level === null) return "nobody";
  const own =
    OWN.has(by) ||
    (p.output_protocols ?? []).some((o) => o.output_protocol_id === by) ||
    (p.protocols ?? []).some((o) => o.protocol_id === by);
  return own ? "speaker" : "other";
}

const isAt = (playerId: string, volume: number) =>
  Math.abs((api.players[playerId]?.volume_level ?? -100) - volume) <= NEAR;

// ---------- what still waits to be put back, per speaker ----------
type Pending = Record<string, { before: number; volume: number }>;
function pending(): Pending {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(PENDING_KEY) ?? "{}");
    return Object.fromEntries(
      Object.entries(raw as Pending).filter(
        ([, p]) => Number.isFinite(p?.before) && Number.isFinite(p?.volume),
      ),
    );
  } catch {
    return {};
  }
}
function keep(playerId: string, what?: Pending[string]) {
  const { [playerId]: _old, ...rest } = pending();
  const next = what ? { ...rest, [playerId]: what } : rest;
  if (Object.keys(next).length)
    localStorage.setItem(PENDING_KEY, JSON.stringify(next));
  else localStorage.removeItem(PENDING_KEY);
}

let unlock: (() => void) | null = null;
function claim() {
  letGo();
  const held = new Promise<void>((resolve) => (unlock = resolve));
  void navigator.locks?.request(LOCK, () => held).catch(() => undefined);
}
function letGo() {
  unlock?.();
  unlock = null;
}

export interface VolumeHold {
  /** nobody has turned the speaker up or down since */
  still(): boolean;
  restore(): Promise<void>;
  /** Sends it at once, for a page that closes and cannot wait for an answer. */
  restoreNow(): void;
}

/** Sets a speaker to a volume for a while. Fails when it does not take it. */
export async function holdVolume(
  playerId: string,
  volume: number,
): Promise<VolumeHold> {
  const now = api.players[playerId]?.volume_level ?? null;
  if (now === null) throw new Error($t("equalizer.levels.blocked.no_volume"));
  // an earlier check may not have got it back to its own volume
  const left = pending()[playerId];
  const before = left && isAt(playerId, left.volume) ? left.before : now;
  const still = () => isAt(playerId, volume);
  if (now === volume && before === volume)
    return { still, restore: async () => undefined, restoreNow: () => {} };
  claim();
  keep(playerId, { before, volume });
  const restore = async () => {
    try {
      await api.playerCommandVolumeSet(playerId, before);
      keep(playerId);
    } finally {
      letGo();
    }
  };
  try {
    await api.playerCommandVolumeSet(playerId, volume);
    await wait(SETTLE_MS);
    if (!still()) throw new Error($t("equalizer.levels.volume_not_taken"));
  } catch (err) {
    await restore().catch(() => undefined);
    throw err;
  }
  return {
    still,
    restore,
    restoreNow: () =>
      void api.playerCommandVolumeSet(playerId, before).catch(() => undefined),
  };
}

async function putBack() {
  for (const [id, { before, volume }] of Object.entries(pending())) {
    // one that is away is put back when it is here again
    if (!api.players[id]?.available) continue;
    try {
      if (isAt(id, volume)) await api.playerCommandVolumeSet(id, before);
      keep(id);
    } catch {
      // tried again at the next visit
    }
  }
}
/** The volumes that a check never got to put back. One changed since is left alone. */
export async function restorePendingVolume(): Promise<void> {
  if (unlock) return;
  if (!navigator.locks) return putBack();
  await navigator.locks.request(LOCK, { ifAvailable: true }, (lock) =>
    lock ? putBack() : undefined,
  );
}
