// Whether a choice can play for the user bedtime plays as. Music Assistant streams from the music
// sources that user may use (their provider filter, which an administrator can read; empty for
// all). A playlist belongs to the account it is on; a podcast, album or audiobook of a
// streaming service plays on any account of that service the user has. A local source (Music
// Assistant's own playlists, files) is not judged here. Pure, so it is tested without a
// server. Claude AI, 2026-12-21.
import { MediaType } from "@/plugins/api/interfaces";

/** yes, no, or not known (the user's sources or the item's could not be read) */
export type Access = "yes" | "no" | "unknown";

export interface Source {
  instance: string;
  domain: string;
}

export interface AccessRules {
  /** the domains of the streaming services */
  streaming: Set<string>;
  /** the domain of a provider instance */
  domainOf: (instance: string) => string;
}

/** The domain an instance id names, such as "spotify" of "spotify--abc". */
export const domainFromId = (instance: string) => instance.split("--")[0];

export function canPlayFor(
  sources: Source[] | null,
  mediaType: MediaType,
  filter: string[] | null,
  rules: AccessRules,
): Access {
  if (!filter || !sources?.length) return "unknown";
  if (!filter.length) return "yes";
  const strict = mediaType === MediaType.PLAYLIST;
  const domains = new Set(filter.map(rules.domainOf));
  const plays = (s: Source) =>
    !rules.streaming.has(s.domain) ||
    filter.includes(s.instance) ||
    (!strict && domains.has(s.domain));
  return sources.some(plays) ? "yes" : "no";
}

/** The sources of an item's provider mappings. */
export const sourcesOf = (
  mappings: { provider_instance: string; provider_domain: string }[],
): Source[] =>
  mappings.map((m) => ({
    instance: m.provider_instance,
    domain: m.provider_domain,
  }));
