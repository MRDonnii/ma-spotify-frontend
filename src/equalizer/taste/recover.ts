// The way back to the speaker's own sound when a taste test could not put it back itself, as the
// connection was gone. A closed app is taken care of when it opens again (menu.ts).
// Claude AI, 2026-12-20.
import { api, ConnectionState } from "@/plugins/api";
import type { DSPConfig } from "@/plugins/api/interfaces";
import { sameChain } from "../applyEq";
import { isEvening, mapNormal, withoutEvening } from "../evening/layer";
import { PENDING_KEY } from "../measure/pendingKey";
import {
  clearPendingDsp,
  hasPendingDsp,
  restorePendingDsp,
  type HeldDsp,
} from "../measure/session";
import { isTestSound, withoutTestTone } from "./variants";

const RETRY_MS = 2000;
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** The sound from before the test. A setting chosen elsewhere meanwhile stays (heldDsp.ts), and
 *  one that was added to a sound of the test stays without that sound. */
export async function giveBack(
  playerId: string,
  original: DSPConfig,
  put: HeldDsp,
): Promise<void> {
  const now = await api.getDSPConfig(playerId).catch(() => null);
  if (now && isTestSound(now)) {
    const rest = withoutTestTone(now);
    put.changed(now);
    // evening mode was left out of the test, so without it nothing has changed yet
    const normal = withoutEvening(original);
    // with its DSP off the speaker's own filters were silenced too: that is put back whole
    if (normal.enabled && !sameChain(normal, rest)) {
      const next = isEvening(rest) ? rest : mapNormal(original, () => rest);
      const kept = await api.saveDSPConfig(playerId, next).catch(() => null);
      if (kept) {
        clearPendingDsp();
        return;
      }
    }
  }
  await put();
}

/** Signed in again: before that the server only says no. */
const reachable = () =>
  api.state.value === ConnectionState.AUTHENTICATED ||
  api.state.value === ConnectionState.INITIALIZED;

/** Which setting waits to be put back: the moment it was kept, the same until it is back. */
function waits(): unknown {
  try {
    return JSON.parse(localStorage.getItem(PENDING_KEY) ?? "null")?.at;
  } catch {
    return undefined;
  }
}

let trying: Promise<void> | null = null;
/** Puts the speaker's sound back as soon as the server answers. Done when it is, or when
 *  something else put it back or has the speaker now. */
export function restoreSoon(): Promise<void> {
  trying ??= (async () => {
    const mine = waits();
    while (hasPendingDsp() && waits() === mine) {
      if (reachable()) await restorePendingDsp();
      if (hasPendingDsp()) await wait(RETRY_MS);
    }
  })().finally(() => (trying = null));
  return trying;
}
