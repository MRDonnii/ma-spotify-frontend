// The family's music as saved in the user preference equalizer_family: which members are shown
// (null until chosen, then the default is worked out), the row's title (null: made from their
// names), and a colour and initial per member. Fields this app does not know are kept. Pure, so
// it is tested without a server. Claude AI, 2026-12-21.

export const FAMILY_PREFERENCE_KEY = "equalizer_family";
export const FAMILY_FORMAT = 1;
export const MAX_TITLE = 60;
export const MAX_INITIAL = 2;

/** The colours a member can have, the first ones given out in turn by default. */
export const FAMILY_COLOURS = [
  "#1db954",
  "#3b82f6",
  "#f59e0b",
  "#ec4899",
  "#8b5cf6",
  "#14b8a6",
  "#ef4444",
  "#64748b",
] as const;

export interface FamilyMember {
  /** the Music Assistant user id */
  user: string;
  /** a colour of the badge, null for the default */
  colour: string | null;
  /** one or two letters on the badge, null for the first letter of the name */
  initial: string | null;
  [key: string]: unknown;
}

export interface FamilyState {
  /** the members shown, in order; null until chosen (the default is used) */
  members: FamilyMember[] | null;
  /** the row's title, null to make it from the names */
  title: string | null;
  [key: string]: unknown;
}

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const text = (v: unknown, max: number): string | null =>
  typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null;
const COLOUR = /^#[0-9a-f]{6}$/i;

function readMember(raw: unknown): FamilyMember | null {
  if (!isObject(raw) || typeof raw.user !== "string" || !raw.user) return null;
  return {
    ...raw,
    user: raw.user,
    colour:
      typeof raw.colour === "string" && COLOUR.test(raw.colour)
        ? raw.colour
        : null,
    initial: text(raw.initial, MAX_INITIAL),
  };
}

/** What is saved, made safe to use: anything broken is left out, unknown fields are kept. */
export function readFamily(stored: unknown): FamilyState {
  const raw = isObject(stored) ? stored : {};
  const { v: _format, ...rest } = raw;
  let members: FamilyMember[] | null = null;
  if (Array.isArray(raw.members)) {
    const seen = new Set<string>();
    members = [];
    for (const m of raw.members.map(readMember)) {
      if (!m || seen.has(m.user)) continue;
      seen.add(m.user);
      members.push(m);
    }
  }
  return { ...rest, members, title: text(raw.title, MAX_TITLE) };
}

export const packFamily = (state: FamilyState): Record<string, unknown> => ({
  ...state,
  v: FAMILY_FORMAT,
});

export const familyFromNewerApp = (stored: unknown) =>
  isObject(stored) && typeof stored.v === "number" && stored.v > FAMILY_FORMAT;

export const emptyFamily = (): FamilyState => ({ members: null, title: null });

export const newMember = (user: string): FamilyMember => ({
  user,
  colour: null,
  initial: null,
});

/** A member's colour: the chosen one, else one given by the place in the list. */
export const colourOf = (m: Pick<FamilyMember, "colour">, index: number) =>
  m.colour ?? FAMILY_COLOURS[Math.max(0, index) % FAMILY_COLOURS.length];

/** A member's letters: the chosen ones, else the first letter of the name. */
export function initialOf(
  m: Pick<FamilyMember, "initial">,
  name: string | null,
): string {
  if (m.initial) return m.initial;
  const first = (name ?? "").trim().charAt(0);
  return first ? first.toLocaleUpperCase() : "?";
}

/** What a user needs to be one of the family by default. */
export interface Candidate {
  user_id: string;
  role: string;
  enabled: boolean;
}

/** The members by default: enabled users who are not administrators, service accounts or
 *  guests, are not the signed-in user, and have a streaming account of their own. Empty when
 *  the users or the accounts could not be read. */
export function defaultMembers(
  users: Candidate[] | null,
  ownsStreaming: ((user: string) => boolean) | null,
  self: string | null,
): string[] {
  if (!users || !ownsStreaming) return [];
  const skip = new Set(["admin", "service", "guest"]);
  return users
    .filter((u) => u.enabled && !skip.has(u.role) && u.user_id !== self)
    .filter((u) => ownsStreaming(u.user_id))
    .map((u) => u.user_id);
}

/** The members shown: the chosen ones, else those of `defaults`. */
export const membersShown = (
  state: FamilyState,
  defaults: string[],
): FamilyMember[] => state.members ?? defaults.map(newMember);

/** "A", "A and B", "A, B and C", with `and` the language's word. */
export function joinNames(names: string[], and: string): string {
  if (names.length < 2) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} ${and} ${names[names.length - 1]}`;
}

/** The names joined, the last one made possessive: Danish "Ana og Bos", "Klaus'";
 *  English "Ana and Bo's". */
export function possessiveNames(
  names: string[],
  and: string,
  locale: string,
): string {
  if (!names.length) return "";
  const joined = joinNames(names, and);
  if (!locale.startsWith("da")) return `${joined}'s`;
  return /[sxz]$/i.test(joined) ? `${joined}'` : `${joined}s`;
}
