// Who bedtime plays as. Music Assistant streams a queue item with the account of the user it was
// played for: a command with the argument `user` plays for that user (impersonation), so their
// own music account streams and their history and progress are kept. Playing for someone else
// needs the scope users.impersonate (an administrator, or Home Assistant's own user); the user
// played for must also be allowed the room (their player filter). Pure, so it is tested
// without a server. Claude AI, 2026-12-21.
import type { User } from "@/plugins/api/interfaces";
import type { Bedtime } from "./data";

/** The user a setup wants to play as: its own choice, else the person of the first of its
 *  rooms that has one; null for whoever starts it. */
export function wantedUser(
  b: Pick<Bedtime, "playAs" | "rooms">,
  people: Record<string, string>,
): string | null {
  if (b.playAs) return b.playAs;
  for (const room of b.rooms) if (people[room]) return people[room];
  return null;
}

export interface PlayAs {
  /** what goes in the command's `user`; null plays as the signed-in user */
  user: string | null;
  /** someone else was wanted, but the signed-in user may not play as others */
  blocked: boolean;
}

/** How a setup is played by the signed-in user `self`. */
export function playAs(
  wanted: string | null,
  self: string | null,
  canImpersonate: boolean,
): PlayAs {
  if (!wanted || wanted === self) return { user: null, blocked: false };
  return canImpersonate
    ? { user: wanted, blocked: false }
    : { user: null, blocked: true };
}

/** The rooms the user may not use, when that is known (an empty player filter allows all). */
export function roomsNotAllowed(
  user: Pick<User, "player_filter"> | undefined,
  rooms: string[],
): string[] {
  const filter = user?.player_filter ?? [];
  if (!filter.length) return [];
  return rooms.filter((r) => !filter.includes(r));
}

/** The user's music accounts of a streaming service, from the sources Music Assistant lets
 *  them use, when known; `streamingDomains` says which services stream. */
export function streamingAccounts(
  user: Pick<User, "provider_filter"> | undefined,
  streamingDomains: Set<string>,
): string[] {
  return (user?.provider_filter ?? []).filter((id) =>
    streamingDomains.has(id.split("--")[0]),
  );
}
