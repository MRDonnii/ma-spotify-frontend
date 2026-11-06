import { describe, expect, it } from "vitest";
import { colorFromPixels, DEFAULT_ARTWORK_COLOR } from "./artworkColor";

const pixels = (...rgba: number[][]) => new Uint8ClampedArray(rgba.flat());

describe("colorFromPixels", () => {
  it("falls back when every pixel is transparent", () => {
    expect(colorFromPixels(pixels([255, 0, 0, 0]))).toBe(DEFAULT_ARTWORK_COLOR);
  });

  it("keeps a dark red readable under white text", () => {
    expect(colorFromPixels(pixels([200, 20, 20, 255]))).toBe("#c31313");
  });

  it("lifts near-black artwork to a visible tint", () => {
    const color = colorFromPixels(pixels([10, 10, 30, 255]));
    expect(color).not.toBe("#0a0a1e");
  });
});
