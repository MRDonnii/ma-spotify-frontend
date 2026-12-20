// A simulated listening room whose true response is known, to judge the room measurement against.
// Nothing here uses the equalizer's own code: filters come from the analog prototypes, the room
// from the wave equation (modes) below 300 Hz and from mirrored sources above. Deterministic.
// Claude AI, 2026-12-20.

export const FS = 48000;
const C = 343;

// ---------- numbers ----------
/** A seeded random generator (mulberry32), 0..1. */
export function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** Normally distributed numbers. */
export function gaussian(seed: number): () => number {
  const r = random(seed);
  return () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
}

const tables = new Map<number, [Float64Array, Float64Array]>();
function table(n: number) {
  let t = tables.get(n);
  if (!t) {
    t = [new Float64Array(n / 2), new Float64Array(n / 2)];
    for (let i = 0; i < n / 2; i++) {
      t[0][i] = Math.cos((2 * Math.PI * i) / n);
      t[1][i] = Math.sin((2 * Math.PI * i) / n);
    }
    tables.set(n, t);
  }
  return t;
}
/** In-place FFT with a table of twiddles (the equalizer's own runs a recursion). */
export function transform(
  re: Float64Array,
  im: Float64Array,
  inverse = false,
): void {
  const n = re.length;
  const [cos, sin] = table(n);
  const way = inverse ? 1 : -1;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      const a = re[i];
      re[i] = re[j];
      re[j] = a;
      const b = im[i];
      im[i] = im[j];
      im[j] = b;
    }
  }
  for (let half = 1; half < n; half *= 2) {
    const step = n / (2 * half);
    for (let i = 0; i < n; i += 2 * half)
      for (let k = 0, t = 0; k < half; k++, t += step) {
        const p = i + k;
        const q = p + half;
        const s = way * sin[t];
        const ar = re[q] * cos[t] - im[q] * s;
        const ai = re[q] * s + im[q] * cos[t];
        re[q] = re[p] - ar;
        im[q] = im[p] - ai;
        re[p] += ar;
        im[p] += ai;
      }
  }
  if (inverse)
    for (let i = 0; i < n; i++) {
      re[i] /= n;
      im[i] /= n;
    }
}

// ---------- filters, from their analog prototypes ----------
export type Shape = "PK" | "LSC" | "HSC" | "HP" | "LP" | "NO";
export interface Section {
  type: Shape;
  freq: number;
  gain?: number;
  q: number;
}

type Complex = [number, number];
const times = (a: Complex, b: Complex): Complex => [
  a[0] * b[0] - a[1] * b[1],
  a[0] * b[1] + a[1] * b[0],
];
const over = (a: Complex, b: Complex): Complex => {
  const d = b[0] * b[0] + b[1] * b[1];
  return [(a[0] * b[0] + a[1] * b[1]) / d, (a[1] * b[0] - a[0] * b[1]) / d];
};

/** H(jx) of a section, x = frequency over centre frequency. */
function prototype(s: Section, x: number): Complex {
  const A = Math.pow(10, (s.gain ?? 0) / 40);
  const root = Math.sqrt(A) / s.q;
  const x2 = x * x;
  switch (s.type) {
    case "PK":
      return over([1 - x2, (x * A) / s.q], [1 - x2, x / (A * s.q)]);
    case "LSC":
      return over([A * (A - x2), A * root * x], [1 - A * x2, root * x]);
    case "HSC":
      return over([A * (1 - A * x2), A * root * x], [A - x2, root * x]);
    case "HP":
      return over([-x2, 0], [1 - x2, x / s.q]);
    case "LP":
      return over([1, 0], [1 - x2, x / s.q]);
    case "NO":
      return over([1 - x2, 0], [1 - x2, x / s.q]);
  }
}

/** An acoustic chain (loudspeaker, microphone) at a frequency, with its phase. */
export const analog = (chain: Section[], f: number): Complex =>
  chain.reduce<Complex>((h, s) => times(h, prototype(s, f / s.freq)), [1, 0]);

/** The same filter as a digital biquad at sample rate fs (bilinear transform), dB. */
export function digitalDb(chain: Section[], f: number, fs = FS): number {
  const warp = (v: number) => Math.tan((Math.PI * v) / fs);
  return chain.reduce((sum, s) => {
    const [re, im] = prototype(s, warp(f) / warp(s.freq));
    return sum + 10 * Math.log10(re * re + im * im);
  }, 0);
}
export const analogDb = (chain: Section[], f: number) => {
  const [re, im] = analog(chain, f);
  return 10 * Math.log10(re * re + im * im);
};

/** A steep low cut: Butterworth of order 4. */
export const cut24 = (freq: number): Section[] => [
  { type: "HP", freq, q: 0.5412 },
  { type: "HP", freq, q: 1.3066 },
];

// ---------- loudspeakers and microphones ----------
export interface Speaker {
  name: string;
  chain: Section[];
  /** plays to the front and, in opposite phase, to the back: m between the two */
  dipole?: number;
  /** where it has fallen 6 dB, Hz */
  lowest: number;
}
const speaker = (name: string, chain: Section[], dipole?: number): Speaker => {
  let lowest = 200;
  while (lowest > 15 && analogDb(chain, lowest) > -6) lowest /= 1.01;
  return { name, chain, dipole, lowest };
};
export const SPEAKERS = {
  tiny: speaker("tiny, -3 dB at 140 Hz", [
    { type: "HP", freq: 140, q: 0.8 },
    { type: "PK", freq: 2500, gain: 2, q: 1 },
  ]),
  small: speaker("small, -3 dB at 65 Hz", [
    ...cut24(65),
    { type: "PK", freq: 1200, gain: -1.5, q: 1 },
  ]),
  large: speaker("large floorstander", [
    ...cut24(27),
    { type: "LSC", freq: 90, gain: 3, q: 0.7 },
  ]),
  dipole: speaker("open baffle", cut24(38), 0.35),
} as const;

/** Speakers no correction was ever tuned to: other limits, other slopes, other colours. */
export const OTHER_SPEAKERS = {
  bookshelf: speaker("bookshelf with a port, -3 dB at 48 Hz", [
    ...cut24(48),
    { type: "PK", freq: 85, gain: 2.5, q: 1 },
    { type: "PK", freq: 3500, gain: -2, q: 1.2 },
  ]),
  sealed: speaker("sealed, a slow fall from 75 Hz", [
    { type: "HP", freq: 75, q: 0.7 },
    { type: "HSC", freq: 7000, gain: 2, q: 0.7 },
  ]),
  sub: speaker("satellites on a subwoofer, a dip where they meet", [
    ...cut24(30),
    { type: "PK", freq: 130, gain: -4, q: 1.5 },
    { type: "LSC", freq: 70, gain: 2, q: 0.7 },
  ]),
  bar: speaker("sound bar, -3 dB at 100 Hz", [
    ...cut24(100),
    { type: "PK", freq: 220, gain: 3, q: 1.2 },
  ]),
} as const;

export const MICS = {
  flat: [] as Section[],
  /** a phone: nothing below 90 Hz or so, and a lift where speech is clear */
  phone: [
    { type: "HP", freq: 90, q: 0.7 },
    { type: "PK", freq: 4500, gain: 5, q: 0.9 },
    { type: "HSC", freq: 11000, gain: -6, q: 0.7 },
  ] as Section[],
  /** a phone that also colours the range a correction works in */
  boxy: [
    { type: "HP", freq: 60, q: 0.7 },
    { type: "PK", freq: 225, gain: 4, q: 1.2 },
    { type: "PK", freq: 5000, gain: 4, q: 1 },
  ] as Section[],
  /** a phone that hears deeper, but less and less of it */
  soft: [
    { type: "HP", freq: 45, q: 0.6 },
    { type: "PK", freq: 350, gain: -2, q: 1 },
    { type: "PK", freq: 7000, gain: 3, q: 0.8 },
  ] as Section[],
} as const;

// ---------- rooms ----------
export type Point = [number, number, number];
export interface Room {
  name: string;
  size: Point;
  /** reverberation time, s: in the bass and above */
  rtBass: number;
  rt: number;
  speaker: Point;
  seat: Point;
}
export const ROOMS = {
  bedroom: {
    name: "small and soft",
    size: [3.6, 3.1, 2.4],
    rtBass: 0.4,
    rt: 0.3,
    speaker: [0.4, 0.8, 0.9],
    seat: [2.7, 1.7, 0.9],
  },
  office: {
    name: "small and hard",
    size: [3.0, 2.6, 2.5],
    rtBass: 0.6,
    rt: 0.6,
    speaker: [0.35, 0.5, 1.0],
    seat: [2.1, 1.5, 1.2],
  },
  living: {
    name: "middle",
    size: [5.2, 4.1, 2.5],
    rtBass: 0.5,
    rt: 0.45,
    speaker: [0.6, 1.0, 0.9],
    seat: [4.1, 2.3, 1.0],
  },
  kitchen: {
    name: "long and narrow",
    size: [6.4, 2.6, 2.4],
    rtBass: 0.6,
    rt: 0.55,
    speaker: [0.4, 0.6, 1.1],
    seat: [3.4, 1.4, 1.2],
  },
  hall: {
    name: "large and hard",
    size: [8.1, 5.6, 2.8],
    rtBass: 0.8,
    rt: 0.8,
    speaker: [0.8, 1.6, 0.9],
    seat: [5.0, 3.0, 1.0],
  },
} as const satisfies Record<string, Room>;

/** Rooms no correction was ever tuned to: other sizes, damping, seats and corners. */
export const OTHER_ROOMS = {
  den: {
    name: "low and very soft",
    size: [4.4, 3.5, 2.2],
    rtBass: 0.35,
    rt: 0.25,
    speaker: [0.5, 2.8, 0.6],
    seat: [3.5, 1.3, 0.95],
  },
  square: {
    name: "nearly square, bare",
    size: [4.0, 3.9, 2.6],
    rtBass: 0.7,
    rt: 0.6,
    speaker: [0.3, 0.35, 1.2],
    seat: [2.2, 2.4, 1.1],
  },
  wall: {
    name: "seat against the back wall",
    size: [4.8, 3.3, 2.7],
    rtBass: 0.5,
    rt: 0.4,
    speaker: [0.5, 1.5, 1.0],
    seat: [4.5, 1.9, 1.1],
  },
  attic: {
    name: "wide, near the speaker",
    size: [5.9, 4.7, 2.1],
    rtBass: 0.45,
    rt: 0.4,
    speaker: [2.6, 0.4, 0.8],
    seat: [3.3, 2.2, 0.9],
  },
  loft: {
    name: "very large, high",
    size: [10.2, 6.3, 3.6],
    rtBass: 0.9,
    rt: 0.7,
    speaker: [1.1, 4.4, 1.0],
    seat: [5.6, 2.9, 1.1],
  },
  nook: {
    name: "tiny",
    size: [2.5, 2.2, 2.35],
    rtBass: 0.45,
    rt: 0.35,
    speaker: [0.3, 1.8, 1.3],
    seat: [1.8, 0.9, 1.2],
  },
} as const satisfies Record<string, Room>;

/** How much less of the sound a speaker sends into the room than to the front, dB. */
const beaming = (f: number) =>
  f <= 250 ? 0 : Math.min(8, 1.7 * Math.log2(f / 250));

const N = 65536;
export const BIN_HZ = FS / N;
/** Below the first only the modes count, above the second only the mirrored sources. */
const CROSS: [number, number] = [260, 380];
const MODES_TO = 520;
const MIRROR_S = 0.09;

const distance = (a: Point, b: Point) =>
  Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** The room below CROSS: the sum of its standing waves. */
function modes(
  room: Room,
  from: Point,
  to: Point,
  re: Float64Array,
  im: Float64Array,
  sign: number,
) {
  const [lx, ly, lz] = room.size;
  const V = lx * ly * lz;
  const damp = (2 * 6.91) / room.rtBass / C;
  const last = Math.ceil(CROSS[1] / BIN_HZ);
  const kMax = (2 * Math.PI * MODES_TO) / C;
  const at = (n: number, l: number, a: number, b: number) =>
    Math.cos((n * Math.PI * a) / l) * Math.cos((n * Math.PI * b) / l);
  for (let nx = 0; (nx * Math.PI) / lx <= kMax; nx++)
    for (let ny = 0; (ny * Math.PI) / ly <= kMax; ny++)
      for (let nz = 0; (nz * Math.PI) / lz <= kMax; nz++) {
        const k2 =
          ((nx * Math.PI) / lx) ** 2 +
          ((ny * Math.PI) / ly) ** 2 +
          ((nz * Math.PI) / lz) ** 2;
        if (k2 > kMax * kMax) continue;
        const w =
          (sign *
            4 *
            Math.PI *
            (nx ? 2 : 1) *
            (ny ? 2 : 1) *
            (nz ? 2 : 1) *
            at(nx, lx, from[0], to[0]) *
            at(ny, ly, from[1], to[1]) *
            at(nz, lz, from[2], to[2])) /
          V;
        if (!w) continue;
        for (let b = 1; b <= last; b++) {
          const k = (2 * Math.PI * b * BIN_HZ) / C;
          const x = k2 - k * k;
          const y = damp * k;
          const d = x * x + y * y;
          re[b] += (w * x) / d;
          im[b] -= (w * y) / d;
        }
      }
}

/** The room above CROSS: mirrored sources for the early sound, a fading noise after it. */
function mirrors(room: Room, from: Point, to: Point, seed: number) {
  const [lx, ly, lz] = room.size;
  const V = lx * ly * lz;
  const S = 2 * (lx * ly + lx * lz + ly * lz);
  const keep = Math.exp((-0.0805 * V) / (S * room.rt));
  const out = new Float64Array(N);
  const far = MIRROR_S * C;
  const images = (l: number, s: number, r: number) => {
    const list: [number, number][] = [];
    for (let n = -Math.ceil(far / l); n <= Math.ceil(far / l); n++)
      list.push(
        [n * 2 * l + s - r, Math.abs(2 * n)],
        [n * 2 * l - s - r, Math.abs(2 * n - 1)],
      );
    return list.filter(([d]) => Math.abs(d) < far);
  };
  const ys = images(ly, from[1], to[1]);
  const zs = images(lz, from[2], to[2]);
  for (const [dx, bx] of images(lx, from[0], to[0]))
    for (const [dy, by] of ys)
      for (const [dz, bz] of zs) {
        const r = Math.sqrt(dx * dx + dy * dy + dz * dz);
        const bounces = bx + by + bz;
        if (r > far || !bounces) continue;
        const t = (r / C) * FS;
        const i = Math.floor(t);
        const g = Math.pow(keep, bounces) / r;
        out[i] += g * (1 - (t - i));
        out[i + 1] += g * (t - i);
      }
  const noise = gaussian(seed);
  const power = (4 * Math.PI * C) / V / FS;
  for (let i = Math.round(MIRROR_S * FS); i < FS; i++)
    out[i] += noise() * Math.sqrt(power * Math.exp((-13.8 * i) / FS / room.rt));
  return out;
}

/** A chain at every bin: the same few speakers and microphones are used again and again. */
const spectra = new Map<readonly Section[], [Float64Array, Float64Array]>();
function spectrum(chain: readonly Section[]) {
  let s = spectra.get(chain);
  if (!s) {
    s = [new Float64Array(N / 2), new Float64Array(N / 2)];
    for (let b = 1; b < N / 2; b++)
      [s[0][b], s[1][b]] = analog(chain as Section[], b * BIN_HZ);
    spectra.set(chain, s);
  }
  return s;
}

export interface Path {
  /** what reaches the spot: the impulse response at 48 kHz */
  re: Float64Array;
  im: Float64Array;
}

/** The sound of a speaker in a room at one spot, as a spectrum (bins of BIN_HZ). */
export function path(
  room: Room,
  speakerOf: Speaker,
  spot: Point,
  seed = 1,
  from: Point = room.speaker,
): Path {
  const re = new Float64Array(N);
  const im = new Float64Array(N);
  const gap = speakerOf.dipole;
  if (gap) {
    modes(room, [from[0] + gap / 2, from[1], from[2]], spot, re, im, 1);
    modes(room, [from[0] - gap / 2, from[1], from[2]], spot, re, im, -1);
    // its own equalizing: the two halves cancel more the lower it goes
    for (let b = 1; b <= CROSS[1] / BIN_HZ; b++) {
      const lift =
        1 / (2 * Math.sin((Math.PI * Math.min(b * BIN_HZ, 400) * gap) / C));
      const a = re[b];
      re[b] = -im[b] * lift;
      im[b] = a * lift;
    }
  } else modes(room, from, spot, re, im, 1);
  const early = mirrors(room, from, spot, seed);
  const ei = new Float64Array(N);
  transform(early, ei);
  const r = distance(from, spot);
  const [sr, si] = spectrum(speakerOf.chain);
  for (let b = 1; b < N / 2; b++) {
    const f = b * BIN_HZ;
    const up =
      f <= CROSS[0]
        ? 0
        : f >= CROSS[1]
          ? 1
          : (f - CROSS[0]) / (CROSS[1] - CROSS[0]);
    // the room's share of the sound is duller than what comes straight from the speaker
    const share = Math.pow(10, -(beaming(f) + (gap ? 4.8 : 0)) / 20);
    const turn = (-2 * Math.PI * f * r) / C;
    const hr = re[b] * (1 - up) + up * (early[b] * share + Math.cos(turn) / r);
    const hi = im[b] * (1 - up) + up * (ei[b] * share + Math.sin(turn) / r);
    const edge = f < 21000 ? 1 : Math.max(0, (23500 - f) / 2500);
    re[b] = (hr * sr[b] - hi * si[b]) * edge;
    im[b] = (hr * si[b] + hi * sr[b]) * edge;
  }
  return { re, im };
}

/** The same sound through a microphone. */
export function through(p: Path, chain: readonly Section[]): Path {
  const [mr, mi] = spectrum(chain);
  return {
    re: p.re.map((v, b) => (b < N / 2 ? v * mr[b] - p.im[b] * mi[b] : 0)),
    im: p.im.map((v, b) => (b < N / 2 ? v * mr[b] + p.re[b] * mi[b] : 0)),
  };
}

/** Two speakers playing the same, the second one late. */
export function together(a: Path, b: Path, lateS: number): Path {
  const re = a.re.slice();
  const im = a.im.slice();
  for (let k = 1; k < N / 2; k++) {
    const turn = -2 * Math.PI * k * BIN_HZ * lateS;
    const [x, y] = times([b.re[k], b.im[k]], [Math.cos(turn), Math.sin(turn)]);
    re[k] += x;
    im[k] += y;
  }
  return { re, im };
}

/** The impulse response of a path. */
export function impulse(p: Path): Float64Array {
  const re = p.re.slice();
  const im = p.im.slice();
  re[0] = im[0] = re[N / 2] = im[N / 2] = 0;
  for (let k = 1; k < N / 2; k++) {
    re[N - k] = re[k];
    im[N - k] = -im[k];
  }
  transform(re, im, true);
  return re;
}

/** The level at `freqs`, averaged over a band around each (its width in octaves), dB. */
export function trueResponse(
  p: Path,
  freqs: number[],
  octaves: (f: number) => number,
): number[] {
  const sum = new Float64Array(N / 2);
  for (let k = 1; k < N / 2; k++)
    sum[k] = sum[k - 1] + p.re[k] ** 2 + p.im[k] ** 2;
  return freqs.map((f) => {
    const half = Math.pow(2, octaves(f) / 2);
    const lo = Math.max(1, Math.round(f / half / BIN_HZ));
    const hi = Math.max(lo, Math.round(Math.min(f * half, 20000) / BIN_HZ));
    return 10 * Math.log10((sum[hi] - sum[lo - 1]) / (hi - lo + 1) + 1e-30);
  });
}

/** Spots around the seat, at ear height (m away at most). */
export function spots(
  room: Room,
  count: number,
  within: number,
  seed: number,
): Point[] {
  const r = random(seed);
  return Array.from({ length: count }, (_, i) => {
    if (!i && seed === SEEN) return [...room.seat] as Point;
    const at = (v: number, size: number, by: number) =>
      Math.min(size - 0.15, Math.max(0.15, v + (2 * r() - 1) * by));
    return [
      at(room.seat[0], room.size[0], within),
      at(room.seat[1], room.size[1], within),
      at(room.seat[2], room.size[2], within / 3),
    ];
  });
}
/** The seed of the spots a user measures; others are for judging the result. */
export const SEEN = 7;
export const UNSEEN = 1234;
