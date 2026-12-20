// One page acts for a planned change, however many are open on phones and computers. They
// share nothing but the user's preferences on the server, where the last one to write wins: a
// page writes its claim, waits until every other claim would have arrived, and acts only if
// its own is still there. Claude AI, 2026-12-20.

export interface Claim {
  /** what is claimed: a speaker and the moment of its change */
  key: string;
  /** the page */
  by: string;
}

/** Longer than a write takes to reach the server. */
export const SETTLE_MS = 4000;
/** A page that claimed and then did nothing (closed, asleep) loses its claim after this. */
export const LEASE_MS = 45_000;

export interface Seen {
  claim: Claim;
  /** when this page first saw it, by its own clock: devices' clocks differ */
  at: number;
}

export type Step =
  /** nobody has it: write a claim */
  | "claim"
  /** claimed, by this page or another: look again later */
  | "wait"
  /** this page's claim stood */
  | "act";

export function nextStep(
  seen: Seen | null,
  key: string,
  me: string,
  now: number,
): Step {
  if (!seen || seen.claim.key !== key) return "claim";
  const age = now - seen.at;
  if (seen.claim.by === me) return age >= SETTLE_MS ? "act" : "wait";
  return age >= LEASE_MS ? "claim" : "wait";
}

/** The claim as this page knows it, with the time it first saw it. */
export const look = (
  before: Seen | null | undefined,
  claim: Claim | undefined,
  now: number,
): Seen | null => {
  if (!claim) return null;
  return before?.claim.key === claim.key && before.claim.by === claim.by
    ? before
    : { claim, at: now };
};
