// The one volume rule as numbers. Claude AI, 2026-12-20.
import { describe, expect, it } from "vitest";
import { MAX_VOLUME_RANGE } from "./layer";
import { capEvening, eveningTop, limitNow } from "./rule";

describe("the one volume rule", () => {
  it("never lets the evening's limit above the room's", () => {
    expect(capEvening(60, 45)).toBe(45);
    expect(capEvening(30, 45)).toBe(30);
    expect(eveningTop(100)).toBe(MAX_VOLUME_RANGE.max);
    // a room below the slider's lowest: evening mode then changes nothing
    expect(eveningTop(5)).toBe(MAX_VOLUME_RANGE.min);
  });

  it("applies the lower of the two in the evening", () => {
    expect(limitNow(80, null)).toBe(80);
    expect(limitNow(80, 40)).toBe(40);
    expect(limitNow(30, 40)).toBe(30);
  });
});
