// Tests of what "Wrapped" works out from the statistics. Claude AI, 2026-12-20.
import type { StatisticsTopItemResult } from "@/plugins/api/interfaces";
import { describe, expect, it } from "vitest";
import {
  facts,
  minutes,
  peak,
  periodStart,
  rhythm,
  roomSongs,
  topRoom,
} from "./wrapped";

const song = (id: string, name = id) => ({
  item_id: id,
  provider: "library",
  media_type: "track",
  name,
});
const top = (id: string, plays: number, name = id) =>
  ({
    item: song(id, name),
    play_count: plays,
  }) as unknown as StatisticsTopItemResult;

describe("wrapped", () => {
  it("starts a period as the server does", () => {
    const now = new Date(2026, 11, 20, 15);
    const s = now.getTime() / 1000;
    expect(periodStart("today", now)).toBe(
      new Date(2026, 11, 20).getTime() / 1000,
    );
    expect(periodStart("week", now)).toBe(s - 7 * 86400);
    expect(periodStart("month", now)).toBe(s - 30 * 86400);
    expect(periodStart("all_time", now)).toBe(0);
  });

  it("finds the busiest weekday and hour, nights and weekends", () => {
    expect(peak([0, 0])).toBeNull();
    const r = rhythm([
      { weekday: 0, hour: 8, value: 2 },
      { weekday: 5, hour: 23, value: 5 },
      { weekday: 6, hour: 2, value: 3 },
    ]);
    expect(r).toEqual({
      weekday: 5,
      hour: 23,
      night: 0.8,
      weekend: 0.8,
      total: 10,
    });
  });

  it("picks the room with the most songs", () => {
    expect(topRoom([])).toBeNull();
    expect(
      topRoom([
        { queueId: "a", songs: 2 },
        { queueId: "b", songs: 5 },
        { queueId: "c", songs: 0 },
      ]),
    ).toEqual({ queueId: "b", songs: 5 });
  });

  it("ranks a room's songs by their plays, by id or by name", () => {
    const ranked = roomSongs(
      [song("x"), song("y"), song("z", "Zed")],
      [top("y", 7), top("other", 3, "Zed")],
    );
    expect(ranked.map((r) => [r.item.item_id, r.plays])).toEqual([
      ["y", 7],
      ["z", 3],
      ["x", 0],
    ]);
  });

  it("adds up the minutes and only tells facts the numbers carry", () => {
    const m = minutes([
      { name: "A", minutes: 300 },
      { name: "B", minutes: 100 },
    ]);
    expect(m).toEqual({ total: 400, artists: 2, topShare: 0.75, topName: "A" });
    const r = rhythm([{ weekday: 6, hour: 23, value: 20 }]);
    expect(facts(m, r, 500).map((f) => f.key)).toEqual([
      "artists",
      "top_share",
      "night",
      "weekend",
      "films",
    ]);
    expect(facts(minutes([]), rhythm([]), 500)).toEqual([]);
    expect(facts({ ...m, artists: 500 }, r, 500)[0].key).toBe("artists_many");
  });
});
