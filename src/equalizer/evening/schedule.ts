// When evening mode goes on and off: from–to times on chosen weekdays, in the time zone the
// plan was made in. A period may run past midnight and then belongs to the day it began.
// Claude AI, 2026-12-20.

export interface Plan {
  id: string;
  /** the speaker it is for; null = all that have no plan of their own */
  player: string | null;
  on: boolean;
  /** "22:00" */
  from: string;
  to: string;
  /** days it begins on, 0 = Sunday … 6 = Saturday */
  days: number[];
  /** while music plays: switch over at once, or wait until it has stopped */
  playing: "switch" | "wait";
  /** IANA time zone, so a phone on a journey does not move the evening */
  zone: string;
}

export interface Change {
  /** ms since 1970 */
  at: number;
  evening: boolean;
}

export const EVERY_DAY = [1, 2, 3, 4, 5, 6, 0];
const DAY_MS = 86_400_000;
const MINUTE_MS = 60_000;
const DAYS_BACK = 8;

export const localZone = () =>
  Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
export const isTime = (v: unknown): v is string =>
  typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
export const isZone = (zone: string) => {
  try {
    new Intl.DateTimeFormat("en", { timeZone: zone });
    return true;
  } catch {
    return false;
  }
};
/** A plan that says when: both times, not the same, and at least one day. */
export const isComplete = (p: Plan) =>
  isTime(p.from) && isTime(p.to) && p.from !== p.to && p.days.length > 0;

const formats = new Map<string, Intl.DateTimeFormat>();
/** The wall clock of a zone at a moment, as if it were UTC. */
function wallClock(at: number, zone: string): number {
  let format = formats.get(zone);
  if (!format) {
    format = new Intl.DateTimeFormat("en-US", {
      timeZone: zone,
      hourCycle: "h23",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
      second: "numeric",
    });
    formats.set(zone, format);
  }
  const part: Record<string, number> = {};
  for (const p of format.formatToParts(at)) part[p.type] = Number(p.value);
  return Date.UTC(
    part.year,
    part.month - 1,
    part.day,
    part.hour,
    part.minute,
    part.second,
  );
}

/** The moment a zone's clock shows `wall` (a time written as if it were UTC). In the hour that
 *  comes twice it is the first one; in the hour that is skipped, as much after the jump. */
export function momentOf(wall: number, zone: string): number {
  const offsets = [wall - DAY_MS, wall + DAY_MS].map(
    (at) => wallClock(at, zone) - Math.floor(at / 1000) * 1000,
  );
  const fits = offsets
    .map((offset) => wall - offset)
    .filter((at) => wallClock(at, zone) === wall);
  return fits.length ? Math.min(...fits) : wall - offsets[0];
}

const minutes = (time: string) =>
  Number(time.slice(0, 2)) * 60 + Number(time.slice(3));

/** A plan's changes from a week back to a week ahead, in order. */
export function changes(plan: Plan, now: number): Change[] {
  if (!plan.on || !isComplete(plan)) return [];
  const midnight = Math.floor(wallClock(now, plan.zone) / DAY_MS) * DAY_MS;
  const out: Change[] = [];
  for (let d = -DAYS_BACK; d <= DAYS_BACK; d++) {
    const day = midnight + d * DAY_MS;
    if (!plan.days.includes(new Date(day).getUTCDay())) continue;
    const past = plan.to <= plan.from ? DAY_MS : 0;
    out.push(
      {
        at: momentOf(day + minutes(plan.from) * MINUTE_MS, plan.zone),
        evening: true,
      },
      {
        at: momentOf(day + past + minutes(plan.to) * MINUTE_MS, plan.zone),
        evening: false,
      },
    );
  }
  return out.sort((a, b) => a.at - b.at);
}

/** The change that was due last, and the one that comes next. */
export const lastChange = (plan: Plan, now: number): Change | null =>
  changes(plan, now)
    .filter((c) => c.at <= now)
    .pop() ?? null;
export const nextChange = (plan: Plan, now: number): Change | null =>
  changes(plan, now).find((c) => c.at > now) ?? null;

/** A speaker's own plan comes before the one for all, also when its own is switched off. */
export const planFor = (plans: Plan[], player: string): Plan | null =>
  plans.find((p) => p.player === player) ??
  plans.find((p) => p.player === null) ??
  null;

export interface DueInput {
  plan: Plan | null;
  now: number;
  /** when evening mode was last switched, by hand or by the plan */
  done: number;
  playing: boolean;
}

/** The change that has to be made now. Each counts once: what is switched by hand afterwards
 *  stays until the next one, and one that was missed is made late, not skipped. */
export function due({ plan, now, done, playing }: DueInput): Change | null {
  const change = plan && lastChange(plan, now);
  if (!plan || !change || change.at <= done) return null;
  return playing && plan.playing === "wait" ? null : change;
}
