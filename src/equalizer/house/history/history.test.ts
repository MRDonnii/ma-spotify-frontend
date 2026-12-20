// Tests of the history's logic with a fake play history. Claude AI, 2026-12-20.
import { describe, expect, it } from "vitest";
import {
  countAll,
  groupByDay,
  locateTimes,
  lowerBound,
  matches,
  periodRange,
  roomIndex,
  withRooms,
  type CountAfter,
  type PlayItem,
} from "./timeline";

/** A server with these play times (newest first), counting the calls. */
function fake(times: number[]) {
  const calls = { n: 0 };
  const count: CountAfter = async (after, offset, limit) => {
    calls.n++;
    const prefix = times.filter((t) => t >= after).length;
    return Math.max(0, Math.min(limit, prefix - offset));
  };
  return { count, calls };
}

const song = (id: string, name = id): PlayItem => ({
  item_id: id,
  provider: "library",
  media_type: "track",
  name,
});

describe("history times", () => {
  const now = 1_800_000_000;
  const times = [now - 100, now - 400, now - 400, now - 4000, now - 90_000];

  it("finds every time to the minute", async () => {
    const { count, calls } = fake(times);
    const found = await locateTimes(count, 0, times.length, now - 100_000, now);
    found.forEach((t, i) => {
      expect(t).toBeLessThanOrEqual(times[i]);
      expect(Math.floor(t / 60)).toBe(Math.floor(times[i] / 60));
    });
    expect(calls.n).toBeLessThan(60);
  });

  it("works on a later page", async () => {
    const { count } = fake(times);
    const found = await locateTimes(count, 3, 2, now - 100_000, now - 400 + 60);
    expect(times[3] - found[0]).toBeLessThan(60);
    expect(times[4] - found[1]).toBeLessThan(60);
  });

  it("finds how far back a page goes", async () => {
    const { count } = fake(times);
    const low = await lowerBound(count, 0, times.length, now);
    expect(low).toBeLessThanOrEqual(times[4]);
    expect(await lowerBound(fake([5]).count, 0, 1, now)).toBeLessThanOrEqual(5);
  });

  it("counts the plays after a moment", async () => {
    const many = Array.from({ length: 37 }, (_, i) => now - i * 100);
    const { count } = fake(many);
    expect(await countAll(count, now - 1000)).toBe(11);
    expect(await countAll(count, now + 1)).toBe(0);
    expect(await countAll(count, 0)).toBe(37);
  });
});

describe("history periods", () => {
  const now = new Date(2026, 11, 20, 9, 30);
  const s = (d: Date) => Math.floor(d.getTime() / 1000);

  it("last night is 18:00 until 04:00", () => {
    expect(periodRange("evening", now)).toEqual({
      from: s(new Date(2026, 11, 19, 18)),
      to: s(new Date(2026, 11, 20, 4)),
    });
    // at 02:00 the night is not over yet
    const early = new Date(2026, 11, 20, 2);
    expect(periodRange("evening", early).to).toBeNull();
  });

  it("today, a week, everything and chosen dates", () => {
    expect(periodRange("today", now).from).toBe(s(new Date(2026, 11, 20)));
    expect(periodRange("week", now).from).toBe(s(new Date(2026, 11, 14)));
    expect(periodRange("all", now)).toEqual({ from: null, to: null });
    expect(
      periodRange("custom", now, { from: "2026-12-01", to: "2026-12-02" }),
    ).toEqual({
      from: s(new Date(2026, 11, 1)),
      to: s(new Date(2026, 11, 3)),
    });
    expect(periodRange("custom", now, { from: "", to: "nonsense" })).toEqual({
      from: null,
      to: null,
    });
  });
});

describe("history rooms and rows", () => {
  it("gives the room to a song's newest play only", () => {
    const rooms = roomIndex([
      { queueId: "bath", items: [song("a")] },
      { queueId: "kitchen", items: [song("b")] },
    ]);
    const plays = withRooms(
      [
        { item: song("a"), time: 300 },
        { item: song("b"), time: 200 },
        { item: song("a"), time: 100 },
      ],
      rooms,
    );
    expect(plays.map((p) => p.room)).toEqual(["bath", "kitchen", null]);
  });

  it("finds a song by name when the ids differ, unless two rooms have the name", () => {
    const one = roomIndex([{ queueId: "bath", items: [song("x", "Song")] }]);
    expect(
      withRooms([{ item: song("y", "song "), time: 1 }], one)[0].room,
    ).toBe("bath");
    const two = roomIndex([
      { queueId: "bath", items: [song("x", "Song")] },
      { queueId: "hall", items: [song("z", "Song")] },
    ]);
    expect(withRooms([{ item: song("y", "Song"), time: 1 }], two)[0].room).toBe(
      null,
    );
  });

  it("leaves out rooms of songs played again after the period", () => {
    const rooms = roomIndex(
      [{ queueId: "bath", items: [song("a")] }],
      new Set(["track:library:a"]),
    );
    expect(withRooms([{ item: song("a"), time: 1 }], rooms)[0].room).toBe(null);
  });

  it("puts repeats of a day in one row with all their times", () => {
    const day1 = new Date(2026, 11, 19, 22, 23).getTime() / 1000;
    const day0 = new Date(2026, 11, 18, 10).getTime() / 1000;
    const days = groupByDay([
      { item: song("a"), time: day1, room: "bath" },
      { item: song("b"), time: day1 - 200, room: null },
      { item: song("a"), time: day1 - 400, room: null },
      { item: song("a"), time: day0, room: null },
    ]);
    expect(days.map((d) => d.day)).toEqual(["2026-12-19", "2026-12-18"]);
    expect(days[0].rows).toHaveLength(2);
    expect(days[0].rows[0]).toMatchObject({
      room: "bath",
      times: [day1, day1 - 400],
    });
    expect(days[1].rows[0].times).toHaveLength(1);
  });

  it("keeps a row in its own day when times are slightly out of order", () => {
    const d1 = new Date(2026, 11, 19, 0, 0, 30).getTime() / 1000;
    const d0 = d1 - 60;
    const days = groupByDay([
      { item: song("a"), time: d1, room: null },
      { item: song("b"), time: d0, room: null },
      { item: song("c"), time: d1 - 5, room: null },
    ]);
    const all = days.flatMap((d) => d.rows.map((r) => [d.day, r.item.name]));
    expect(all).toHaveLength(3);
    for (const d of days)
      expect(new Set(d.rows.map((r) => r.item.name)).size).toBe(d.rows.length);
  });

  it("searches title and artists without case or accents", () => {
    expect(matches("", "x", [])).toBe(true);
    expect(matches("$ night", "Night Drive", ["Ca$h Band"])).toBe(true);
    expect(matches("oe", "Smørrebrød", [])).toBe(false);
    expect(matches("cafe", "Café", [])).toBe(true);
    expect(matches("ab", "x", ["y"])).toBe(false);
  });
});
