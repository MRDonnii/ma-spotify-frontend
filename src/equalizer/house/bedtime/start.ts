// "Get started": a bedtime setup proposed for each child's room from the family's own library.
// A room is a child's when it has a person, or when its name is a user's name; the playlists,
// podcasts and audiobooks whose names sound like bedtime (startWords.ts) are ranked, the ones
// that can play on the child's own accounts first, and the best two or three are picked. Pure,
// so it is tested without a server. Claude AI, 2026-12-21.
import type { MediaType } from "@/plugins/api/interfaces";
import type { Access, Source } from "./access";
import { emptyBedtime, howsFor, MAX_CHOICES, type Bedtime } from "./data";
import { SLEEP_WORDS, STORY_WORDS } from "./startWords";

/** how many of a room's best candidates are shown */
export const START_SHOWN = 8;
const INSIDE_MIN = 5;

const wordsOf = (text: string) =>
  text
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);

function matches(name: string, tokens: string[], word: string): boolean {
  if (word.includes(" ")) return name.includes(word);
  return word.length >= INSIDE_MIN
    ? tokens.some((t) => t.includes(word))
    : tokens.includes(word);
}

/** How much a name sounds like bedtime: 2 for a sleep word, 1 for a story word, 0 for neither. */
export function bedtimeScore(name: string): number {
  const lower = name.toLowerCase();
  const tokens = wordsOf(lower);
  const has = (list: string[]) => list.some((w) => matches(lower, tokens, w));
  return (has(SLEEP_WORDS) ? 2 : 0) + (has(STORY_WORDS) ? 1 : 0);
}

export interface Room {
  id: string;
  name: string;
}

export interface Person {
  user_id: string;
  username: string;
  display_name: string | null;
}

/** The rooms that are a child's: by the room's person, else by a user whose name is the room's
 *  name or a word of it (only when one user fits). */
export function childRooms(
  rooms: Room[],
  users: Person[],
  people: Record<string, string>,
): { room: Room; user: string }[] {
  const out: { room: Room; user: string }[] = [];
  for (const room of rooms) {
    const person = people[room.id];
    if (person) {
      out.push({ room, user: person });
      continue;
    }
    const words = wordsOf(room.name);
    const fits = users.filter((u) =>
      [u.display_name, u.username].some(
        (n) =>
          !!n &&
          (n.toLowerCase() === room.name.toLowerCase() ||
            words.includes(n.toLowerCase())),
      ),
    );
    if (fits.length === 1) out.push({ room, user: fits[0].user_id });
  }
  return out;
}

export interface Candidate {
  uri: string;
  name: string;
  mediaType: MediaType;
  sources: Source[];
  score: number;
}

export interface Ranked {
  candidate: Candidate;
  access: Access;
}

export interface Proposal {
  room: Room;
  user: string;
  /** the best candidates, the ones that cannot play last */
  ranked: Ranked[];
  /** the uris picked */
  picked: string[];
}

/** The proposal of a room: its candidates ranked and the best that can play picked. */
export function propose(
  room: Room,
  user: string,
  candidates: Candidate[],
  accessOf: (c: Candidate) => Access,
): Proposal {
  const ranked = candidates
    .filter((c) => c.score > 0)
    .map((candidate) => ({ candidate, access: accessOf(candidate) }))
    .sort(
      (a, b) =>
        Number(a.access === "no") - Number(b.access === "no") ||
        b.candidate.score - a.candidate.score ||
        a.candidate.name.localeCompare(b.candidate.name),
    )
    .slice(0, START_SHOWN);
  const picked = ranked
    .filter((r) => r.access !== "no")
    .slice(0, MAX_CHOICES)
    .map((r) => r.candidate.uri);
  return { room, user, ranked, picked };
}

/** The setup a proposal makes: the room, played as its child, the picked choices each starting
 *  the way its kind starts by default, a different one each night. */
export function setupFrom(p: Proposal, name: string): Bedtime {
  const choices = p.picked
    .map((uri) => p.ranked.find((r) => r.candidate.uri === uri)?.candidate)
    .filter((c): c is Candidate => !!c)
    .slice(0, MAX_CHOICES)
    .map((c) => ({
      uri: c.uri,
      name: c.name,
      mediaType: c.mediaType,
      how: howsFor(c.mediaType)[0],
      lastTrack: null,
      started: [],
    }));
  const order = choices.length > 1 ? "rotate" : "first";
  return {
    ...emptyBedtime(),
    name,
    rooms: [p.room.id],
    playAs: p.user,
    choices,
    order,
    rotate: order !== "first",
  };
}
