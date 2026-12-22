import { describe, expect, it, vi } from "vitest";
import { onSample, sampleStart } from "./sampleStart";

const node = (bufferRate: number, speed = 1) =>
  ({
    context: { sampleRate: 48000 },
    buffer: { sampleRate: bufferRate },
    playbackRate: { value: speed },
  }) as unknown as AudioBufferSourceNode;

function run(source: AudioBufferSourceNode, ...args: number[]) {
  const start = vi.fn();
  sampleStart(start).apply(source, args as [number, number, number]);
  return start.mock.calls[0] as number[];
}

describe("sampleStart", () => {
  it("starts pieces that follow each other a whole number of samples apart", () => {
    // as the web player does it: a start between two samples, then the lengths added up
    let time = 3600 + 0.37 / 48000;
    const starts: number[] = [];
    for (let i = 0; i < 1000; i++) {
      starts.push(run(node(48000), time)[0] * 48000);
      time += 0.02;
    }
    for (const [i, at] of starts.entries()) {
      expect(Math.abs(at - Math.round(at))).toBeLessThan(1e-6);
      if (i) expect(Math.round(at) - Math.round(starts[i - 1])).toBe(960);
    }
  });

  it("moves a start by at most half a sample", () => {
    for (const t of [0, 0.123456, 12.3456789])
      expect(Math.abs(onSample(t, 44100) - t)).toBeLessThanOrEqual(0.5 / 44100);
  });

  it("puts the offset on a sample too, and passes on what was given", () => {
    expect(run(node(48000), 1)).toEqual([1]);
    const [when, offset, duration] = run(node(48000), 1, 10.4 / 48000, 0.5);
    expect(when).toBe(1);
    expect(offset).toBeCloseTo(10 / 48000, 12);
    expect(duration).toBe(0.5);
  });

  it("leaves a sound alone that is resampled or changes speed", () => {
    expect(run(node(44100), 0.1234567)).toEqual([0.1234567]);
    expect(run(node(48000, 1.003), 0.1234567)).toEqual([0.1234567]);
  });
});
