// A plain box of a room for the tests: image sources, so that moving a speaker, a seat or a
// hand does to the bass about what it does at home. Claude AI, 2026-12-20.
import { normalise, powerAverage, RESPONSE_FREQS } from "../measure/analysis";

type Vec = [number, number, number];
const SIZE: Vec = [4.1, 5.3, 2.5];
const REFLECT = 0.82;
const ORDER = 4;
const SPEED = 343;
const BASS_TOP = 500;

/** Numbers that look random but are the same every time. */
export function randomFrom(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Every image along one direction: where it is and how many walls it met. */
const images = (at: number, size: number) =>
  Array.from({ length: 2 * ORDER + 1 }, (_, i) => i - ORDER).flatMap((n) => [
    { at: 2 * n * size + at, walls: Math.abs(2 * n) },
    { at: 2 * n * size - at, walls: Math.abs(2 * n - 1) },
  ]);

function responseAt(speaker: Vec, ear: Vec): number[] {
  const [xs, ys, zs] = speaker.map((v, i) => images(v, SIZE[i]));
  const paths: [number, number][] = [];
  for (const x of xs)
    for (const y of ys)
      for (const z of zs) {
        const walls = x.walls + y.walls + z.walls;
        if (walls > ORDER * 2) continue;
        const r = Math.hypot(x.at - ear[0], y.at - ear[1], z.at - ear[2]);
        paths.push([r, REFLECT ** walls / r]);
      }
  const diffuse =
    10 * Math.log10(paths.reduce((s, [, level]) => s + level * level, 0));
  return RESPONSE_FREQS.map((f) => {
    if (f > BASS_TOP) return diffuse;
    let re = 0;
    let im = 0;
    for (const [r, level] of paths) {
      const phase = (2 * Math.PI * f * r) / SPEED;
      re += level * Math.cos(phase);
      im += level * Math.sin(phase);
    }
    // an ordinary speaker that stops a little under 45 Hz
    const rollOff = -10 * Math.log10(1 + (45 / f) ** 8);
    return 10 * Math.log10(re * re + im * im + 1e-9) + rollOff;
  });
}

const SEAT: Vec = [2.2, 4.2, 1.05];
const MOVES: Vec[] = [
  [0, 0, 0],
  [0.35, 0, 0],
  [-0.35, 0.1, 0],
  [0, -0.35, 0],
  [0.2, 0.3, 0],
];
/** how well a hand finds the same place again, metres either way */
const HAND = 0.12;

/** What the measuring flow gives for a speaker at x, y (metres from two walls). */
export function measureAt(
  x: number,
  y: number,
  positions: number,
  random: () => number,
): number[] {
  const hand = () => (random() * 2 - 1) * HAND;
  return normalise(
    powerAverage(
      MOVES.slice(0, positions).map((m) =>
        responseAt(
          [x, y, 0.8],
          [
            SEAT[0] + m[0] + hand(),
            SEAT[1] + m[1] + hand(),
            SEAT[2] + m[2] + hand(),
          ],
        ),
      ),
    ),
  );
}
