// How a correction does against the truth. Claude AI, 2026-12-20.
import { RESPONSE_FREQS } from "../measure/analysis";
import {
  digitalDb,
  MICS,
  OTHER_ROOMS,
  OTHER_SPEAKERS,
  path,
  ROOMS,
  SEEN,
  SPEAKERS,
  spots,
  through,
  trueResponse,
  UNSEEN,
  type Path,
  type Room,
  type Section,
  type Speaker,
} from "./acoustics";
import type { EqBand } from "../model";

export const FREQS = RESPONSE_FREQS;
export const BANDS = {
  deep: [30, 60],
  bass: [60, 200],
  low: [200, 1000],
  mid: [1000, 4000],
  treble: [4000, 12000],
} as const;

/** The widths the app draws its curves with, written down again. */
export const drawn = (f: number) =>
  f <= 200
    ? 1 / 12
    : f >= 2000
      ? 1 / 3
      : 1 / 12 + (Math.log10(f / 200) * (1 / 3 - 1 / 12)) / 1;

export const within = (lo: number, hi: number) =>
  FREQS.map((f, i) => (f >= lo && f <= hi ? i : -1)).filter((i) => i >= 0);
export const mean = (v: number[]) =>
  v.reduce((s, x) => s + x, 0) / Math.max(1, v.length);
export const rms = (v: number[]) => Math.sqrt(mean(v.map((x) => x * x)));
export const meanIn = (db: number[], lo: number, hi: number) =>
  mean(within(lo, hi).map((i) => db[i]));
export const rmsIn = (db: number[], lo: number, hi: number) =>
  rms(within(lo, hi).map((i) => db[i]));
export const minus = (a: number[], b: number[]) => a.map((v, i) => v - b[i]);
export const plus = (a: number[], b: number[]) => a.map((v, i) => v + b[i]);
/** At the level of its middle (300 Hz-3 kHz), where the app puts its target. */
export const level = (db: number[]) => {
  const m = meanIn(db, 300, 3000);
  return db.map((v) => v - m);
};
export const powerMean = (all: number[][]) =>
  all[0].map(
    (_, i) => 10 * Math.log10(mean(all.map((r) => Math.pow(10, r[i] / 10)))),
  );

export type RoomName = keyof typeof ROOMS | keyof typeof OTHER_ROOMS;
export type SpeakerName = keyof typeof SPEAKERS | keyof typeof OTHER_SPEAKERS;
export type MicName = keyof typeof MICS;
const ALL_ROOMS: Record<RoomName, Room> = { ...ROOMS, ...OTHER_ROOMS };
export const ALL_SPEAKERS: Record<SpeakerName, Speaker> = {
  ...SPEAKERS,
  ...OTHER_SPEAKERS,
};
/** Rooms and speakers to judge on: the ones defects were found with, and a second set. */
export const SETS: { rooms: RoomName[]; speakers: SpeakerName[] }[] = [
  {
    rooms: Object.keys(ROOMS) as RoomName[],
    speakers: ["tiny", "small", "large"],
  },
  {
    rooms: Object.keys(OTHER_ROOMS) as RoomName[],
    speakers: Object.keys(OTHER_SPEAKERS) as SpeakerName[],
  },
];

interface Scene {
  /** three measured spots, as each microphone hears them */
  seen: Record<MicName, number[][]>;
  /** six others on the same seat, as they really are */
  unseen: number[][];
}
const scenes = new Map<string, Scene>();
/** The sound at three measured spots and at six others on the same seat. */
export function scene(room: RoomName, speaker: SpeakerName): Scene {
  const key = `${room}/${speaker}`;
  let s = scenes.get(key);
  if (!s) {
    const r = ALL_ROOMS[room];
    const of = (count: number, m: number, seed: number) =>
      spots(r, count, m, seed).map((at, i) =>
        path(r, ALL_SPEAKERS[speaker], at, seed + i),
      );
    const heard = of(3, 0.35, SEEN);
    s = {
      seen: Object.fromEntries(
        (Object.keys(MICS) as MicName[]).map((mic) => [
          mic,
          heard.map((p) => measuredOne(through(p, MICS[mic]))),
        ]),
      ) as Scene["seen"],
      unseen: of(6, 0.5, UNSEEN).map(measuredOne),
    };
    scenes.set(key, s);
  }
  return s;
}

export function measuredOne(p: Path) {
  return trueResponse(p, FREQS, drawn);
}
/** What the app ends up with when everything goes well: the average of the measured spots. */
export const measured = (room: RoomName, speaker: SpeakerName, mic: MicName) =>
  powerMean(scene(room, speaker).seen[mic]);

/** The whole seat as it really sounds, at spots nobody measured. */
export const seat = (room: RoomName, speaker: SpeakerName) =>
  scene(room, speaker).unseen;

const sections = (bands: EqBand[]): Section[] =>
  bands.map((b) => ({
    type: b.type as Section["type"],
    freq: b.freq,
    gain: b.gain,
    q: b.q,
  }));
/** A correction's response by the bench's own filter formulas. */
export const eqDb = (bands: EqBand[], freqs = FREQS, fs?: number) =>
  freqs.map((f) => digitalDb(sections(bands), f, fs));

/** The app's room curve written down again: +4 dB below 120 Hz, -2 dB above 6 kHz. */
export const HOUSE = FREQS.map((f) =>
  digitalDb(
    [
      { type: "LSC", freq: 120, gain: 4, q: 0.6 },
      { type: "HSC", freq: 6000, gain: -2, q: 0.6 },
    ],
    f,
  ),
);

export interface Verdict {
  /** distance of the whole seat from the target before and after, dB rms */
  before: number;
  after: number;
  /** spots that came closer, of six */
  better: number;
  /** what the correction does to 100-400 Hz against 600-3000 Hz, dB */
  body: number;
  /** where that range lay against the target … */
  bodyBefore: number;
  /** … and where it lies with the correction, dB */
  bodyLeft: number;
  /** the most it lifts below the speaker's own limit */
  belowLimit: number;
  /** what it takes from the octave above the speaker's limit, dB */
  deepLoss: number;
  /** its highest point, dB */
  peak: number;
}

export function judge(
  room: RoomName,
  speaker: SpeakerName,
  bands: EqBand[],
  target: number[],
  hi: number,
): Verdict {
  const all = seat(room, speaker);
  const eq = eqDb(bands);
  const lowest = ALL_SPEAKERS[speaker].lowest;
  const lo = lowest * 1.25;
  const off = (db: number[]) => rmsIn(minus(level(db), target), lo, hi);
  const avg = powerMean(all);
  return {
    before: off(avg),
    after: off(plus(avg, eq)),
    better: all.filter((r) => off(plus(r, eq)) < off(r)).length,
    body: meanIn(eq, 100, 400) - meanIn(eq, 600, 3000),
    bodyBefore: meanIn(minus(level(avg), target), 100, 400),
    bodyLeft: meanIn(minus(level(plus(avg, eq)), target), 100, 400),
    belowLimit: Math.max(...within(20, lowest).map((i) => eq[i])),
    deepLoss: meanIn(eq, lowest, lowest * 2) - meanIn(eq, 600, 3000),
    peak: Math.max(...eq),
  };
}
