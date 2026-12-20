// The microphone's own part of a measurement. (a) A phone and a calibrated microphone that
// measured the same speaker from the same spot give the phone's error, which can be taken out
// of what that phone measures. (b) When one device hears the same peak or the same falling
// treble in several rooms, the microphone is the likely cause: that is only a warning, never a
// correction. Claude AI, 2026-12-20.
import { calibrationAt, RESPONSE_FREQS, type Calibration } from "./analysis";

export interface MicProfile {
  /** the microphone's deviation, frequency and dB (subtracted from a measurement) */
  points: Calibration;
  date: string;
  enabled: boolean;
}

export const deviceKey = (device: string) => device.trim().toLowerCase();

export function cleanMicProfiles(raw: unknown): Record<string, MicProfile> {
  const out: Record<string, MicProfile> = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [key, p] of Object.entries(
    raw as Record<string, Partial<MicProfile>>,
  )) {
    if (!Array.isArray(p?.points)) continue;
    const points = p.points.filter(
      (x): x is [number, number] =>
        Array.isArray(x) && x[0] > 0 && Number.isFinite(x[1]),
    );
    if (points.length < 2) continue;
    out[key] = {
      points,
      date: String(p.date ?? ""),
      enabled: p.enabled !== false,
    };
  }
  return out;
}

interface Measured {
  db: number[];
  device: string;
  calibrated: boolean;
}

/** The profile that applies to a measurement: never to a calibrated one. */
export function profileFor(
  m: Measured,
  mics: Record<string, MicProfile>,
): MicProfile | null {
  if (m.calibrated || !deviceKey(m.device)) return null;
  const p = mics[deviceKey(m.device)];
  return p?.enabled ? p : null;
}

/** The measurement with its device's correction taken out, when there is one. */
export function correctedDb(
  m: Measured,
  mics: Record<string, MicProfile>,
  freqs: number[] = RESPONSE_FREQS,
): number[] {
  const p = profileFor(m, mics);
  return p ? m.db.map((v, i) => v - calibrationAt(p.points, freqs[i])) : m.db;
}

const mean = (v: number[]) =>
  v.reduce((s, x) => s + x, 0) / Math.max(v.length, 1);
const rms = (v: number[]) => Math.sqrt(mean(v.map((x) => x * x)));

/** Average over a band around each frequency (a share of an octave each way). */
function smooth(
  db: number[],
  freqs: number[],
  half: (f: number) => number,
): number[] {
  return freqs.map((f) =>
    mean(db.filter((_, i) => Math.abs(Math.log2(freqs[i] / f)) <= half(f))),
  );
}

// ---------- (a) a device against a calibrated microphone ----------
const PROFILE_LO = 40;
const PROFILE_HI = 16000;
const PROFILE_MAX_DB = 15;
/** More left over than this after smoothing: the two did not stand in the same spot. */
const PROFILE_MAX_SPREAD_DB = 2.5;
/** … judged where the room decides most. */
const SPREAD_RANGE: [number, number] = [60, 3000];

export type ProfileResult =
  | { ok: true; points: Calibration; spreadDb: number }
  | { ok: false; spreadDb: number };

/** The device's error from two measurements of one speaker in one spot. Only its broad shape
 *  is kept: fine differences come from the spot, not from the microphone. */
export function deriveProfile(
  device: number[],
  reference: number[],
  freqs: number[] = RESPONSE_FREQS,
): ProfileResult {
  const level = mean(
    device
      .map((v, i) => v - reference[i])
      .filter((_, i) => freqs[i] >= 200 && freqs[i] <= 2000),
  );
  const diff = device.map((v, i) => v - reference[i] - level);
  // the room decides most in the bass, so only a very broad trend is trusted there
  const broad = smooth(diff, freqs, (f) => (f < 300 ? 0.5 : 0.25));
  const spreadDb = rms(
    diff
      .map((v, i) => v - broad[i])
      .filter(
        (_, i) => freqs[i] >= SPREAD_RANGE[0] && freqs[i] <= SPREAD_RANGE[1],
      ),
  );
  if (spreadDb > PROFILE_MAX_SPREAD_DB) return { ok: false, spreadDb };
  const points: Calibration = [];
  for (let f = PROFILE_LO; f <= PROFILE_HI * 1.01; f *= Math.pow(2, 1 / 3)) {
    const db = calibrationAt(
      freqs.map((x, i) => [x, broad[i]]),
      f,
    );
    points.push([
      Math.round(f),
      Math.round(Math.max(-PROFILE_MAX_DB, Math.min(PROFILE_MAX_DB, db)) * 10) /
        10,
    ]);
  }
  return { ok: true, points, spreadDb };
}

// ---------- (b) the same signs in several rooms ----------
/** Fewer rooms than this can agree by chance. */
export const SIGN_ROOMS = 3;
const PEAK_DB = 3;
/** Rooms of a similar height do share peaks further down; a microphone has none there. */
const PEAK_RANGE: [number, number] = [150, 3000];
/** Up to here ceilings of 2.2-2.8 m still give such a peak, so it may be either. */
const CEILING_HZ = 350;
/** Two peaks this close (octaves) are the same one. */
const PEAK_NEAR = 1 / 8;
/** A good microphone hears a fall of up to 5 dB as well: rooms swallow treble. */
const TREBLE_DROP_DB = 5.5;
const TREBLE_ALIKE = 0.5;

export interface SharedSigns {
  /** a peak all rooms share, Hz and its average height. `ceiling`: equally high rooms share one
   *  there too, so the microphone is only one of two likely causes */
  peak: { freq: number; db: number; ceiling: boolean } | null;
  /** how much the treble falls in all of them, with the same shape (dB, positive) */
  trebleDrop: number | null;
}

/** Peaks that stand out from the octave on each side. */
function peaks(db: number[], freqs: number[]): { freq: number; db: number }[] {
  const around = smooth(db, freqs, () => 1);
  return freqs.flatMap((freq, i) => {
    const over = db[i] - around[i];
    const top = (db[i - 1] ?? -99) <= db[i] && (db[i + 1] ?? -99) < db[i];
    return top &&
      over >= PEAK_DB &&
      freq >= PEAK_RANGE[0] &&
      freq <= PEAK_RANGE[1]
      ? [{ freq, db: over }]
      : [];
  });
}

export function correlation(a: number[], b: number[]): number {
  const ma = mean(a);
  const mb = mean(b);
  let ab = 0;
  let aa = 0;
  let bb = 0;
  a.forEach((v, i) => {
    ab += (v - ma) * (b[i] - mb);
    aa += (v - ma) ** 2;
    bb += (b[i] - mb) ** 2;
  });
  return aa && bb ? ab / Math.sqrt(aa * bb) : 0;
}

/** What measurements of different rooms with one device have in common. */
export function sharedSigns(
  rooms: number[][],
  freqs: number[] = RESPONSE_FREQS,
): SharedSigns {
  if (rooms.length < SIGN_ROOMS) return { peak: null, trebleDrop: null };
  const found = rooms.map((db) => peaks(db, freqs));
  let peak: SharedSigns["peak"] = null;
  for (const p of found[0]) {
    const same = found.map((list) =>
      list.find((x) => Math.abs(Math.log2(x.freq / p.freq)) <= PEAK_NEAR),
    );
    if (!same.every((x) => !!x)) continue;
    const db = mean(same.map((x) => x!.db));
    // one that only the microphone explains says more than a higher one further down
    const freq = mean(same.map((x) => x!.freq));
    const ceiling = freq < CEILING_HZ;
    if (!peak || (peak.ceiling === ceiling ? db > peak.db : peak.ceiling))
      peak = { freq, db, ceiling };
  }
  const range = (db: number[], lo: number, hi: number) =>
    db.filter((_, i) => freqs[i] >= lo && freqs[i] <= hi);
  const drops = rooms.map(
    (db) => mean(range(db, 500, 2000)) - mean(range(db, 7000, 12000)),
  );
  const tops = rooms.map((db) => range(db, 2500, 12000));
  const alike = tops.every((a, i) =>
    tops.slice(i + 1).every((b) => correlation(a, b) >= TREBLE_ALIKE),
  );
  return {
    peak,
    trebleDrop:
      alike && Math.min(...drops) >= TREBLE_DROP_DB ? mean(drops) : null,
  };
}
