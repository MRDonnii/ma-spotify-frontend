import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  AudioChannel,
  DSPFilterType,
  HighLowPassMode,
  ParametricEQBandType,
} from "@/plugins/api/interfaces";
import { describe, expect, it } from "vitest";
import { bandResponse, coefficients } from "../biquad";
import { newBand, type EqBand } from "../model";
import {
  analyse,
  applyCalibration,
  calibrationAt,
  normalise,
  parseCalibration,
  powerAverage,
  RESPONSE_FREQS,
  smoothingOctaves,
} from "./analysis";
import { autoFit, lowerLimit, targetCurve } from "./autofit";
import { dspResponse } from "./dspResponse";
import {
  decodeWav16,
  encodeWav16,
  logSweep,
  SWEEP,
  SWEEP_FILE,
  SWEEP_FILE_RATE,
  sweepSignal,
} from "./sweep";
import { RECORD_SECONDS, RECORD_SECONDS_SLOW, sweepCutOff } from "./session";

const FS = 48000;
const PUBLIC_FILE = resolve(__dirname, "../../../public", SWEEP_FILE);

/** Filters x in place through the bands (cookbook biquads). */
function filter(x: Float64Array, bands: EqBand[]) {
  for (const band of bands) {
    const c = coefficients(band, FS);
    let z1 = 0;
    let z2 = 0;
    for (let i = 0; i < x.length; i++) {
      const v = x[i];
      const y = c.b0 * v + z1;
      z1 = c.b1 * v - c.a1 * y + z2;
      z2 = c.b2 * v - c.a2 * y;
      x[i] = y;
    }
  }
}

/** What a microphone would record: the file's signal through a "room", late and noisy. */
function syntheticRecording(
  room: EqBand[],
  delayS: number,
  noiseDb: number,
  gain = 0.5,
) {
  const signal = sweepSignal(FS);
  const out = new Float64Array(Math.round((delayS + 1) * FS) + signal.length);
  const at = Math.round(delayS * FS);
  for (let i = 0; i < signal.length; i++) out[at + i] = signal[i] * gain;
  filter(out, room);
  let seed = 12345;
  const noise = Math.pow(10, noiseDb / 20);
  for (let i = 0; i < out.length; i++) {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    out[i] += noise * (seed / 2147483648 - 0.5) * 2;
  }
  return out;
}

const ROOM: EqBand[] = [
  { ...newBand(45), gain: 9, q: 6 },
  { ...newBand(110), gain: -7, q: 4 },
  { ...newBand(70, "LSC"), gain: -3, q: 0.7 },
  { ...newBand(3000), gain: 3, q: 1 },
  { ...newBand(30, "HP"), slope: 24 },
];
const SAME = RESPONSE_FREQS.map((f, i) =>
  f >= 35 && f <= 16000 ? i : -1,
).filter((i) => i >= 0);

describe("the sweep", () => {
  it("is an exponential sweep at -12 dBFS with silence around it", () => {
    const sweep = logSweep(FS);
    expect(sweep.length).toBe(SWEEP.seconds * FS);
    let peak = 0;
    for (const v of sweep) peak = Math.max(peak, Math.abs(v));
    expect(peak).toBeCloseTo(Math.pow(10, -12 / 20), 2);
    const file = sweepSignal(FS);
    expect(file.length).toBe((SWEEP.leadIn + SWEEP.seconds + SWEEP.tail) * FS);
    expect(file.slice(0, FS).every((v) => v === 0)).toBe(true);
  });

  it("is the file in public/ the speaker plays", () => {
    const wav = encodeWav16(sweepSignal(SWEEP_FILE_RATE), SWEEP_FILE_RATE);
    // WRITE_SWEEP=1 writes the file (once, when the sweep changes)
    if (process.env.WRITE_SWEEP) writeFileSync(PUBLIC_FILE, wav);
    const onDisk = decodeWav16(new Uint8Array(readFileSync(PUBLIC_FILE)));
    expect(onDisk.fs).toBe(SWEEP_FILE_RATE);
    const ref = sweepSignal(SWEEP_FILE_RATE);
    expect(onDisk.samples.length).toBe(ref.length);
    let worst = 0;
    for (let i = 0; i < ref.length; i++)
      worst = Math.max(worst, Math.abs(onDisk.samples[i] - ref[i]));
    expect(worst).toBeLessThan(2 / 32767);
  });
});

describe("sweep file length", () => {
  it("outlasts the recording, so the queue never plays music into it", () => {
    const fileSeconds = SWEEP.leadIn + SWEEP.seconds + SWEEP.tail;
    expect(fileSeconds).toBeGreaterThan(RECORD_SECONDS_SLOW + 2);
  });

  it("records again, longer, only when a slow speaker is cut off", () => {
    expect(sweepCutOff(SWEEP.leadIn + 1, RECORD_SECONDS)).toBe(false);
    expect(sweepCutOff(SWEEP.leadIn + 5, RECORD_SECONDS)).toBe(true);
  });
});

describe("deconvolution", () => {
  it("finds the room's response whatever the delay, within 1 dB", () => {
    const rec = syntheticRecording(ROOM, 1.73, -70);
    const a = analyse(rec, logSweep(FS), FS);
    expect(a.problem).toBeNull();
    expect(a.delayS).toBeCloseTo(1.73 + SWEEP.leadIn, 2);
    const got = normalise(a.response);
    // the room's own response, smoothed the same way (a 1/12 octave in the bass)
    const roomDb = (f: number) =>
      ROOM.reduce((s, b) => s + bandResponse(b, [f])[0], 0);
    const want = normalise(
      RESPONSE_FREQS.map((f) => {
        const w = smoothingOctaves(f);
        const lo = f * Math.pow(2, -w / 2);
        const hi = f * Math.pow(2, w / 2);
        let sum = 0;
        for (let k = 0; k <= 40; k++)
          sum += Math.pow(10, roomDb(lo + ((hi - lo) * k) / 40) / 10);
        return 10 * Math.log10(sum / 41);
      }),
    );
    const worst = Math.max(...SAME.map((i) => Math.abs(got[i] - want[i])));
    expect(worst).toBeLessThan(1);
  }, 30000);

  it("says when the sweep was too quiet or clipped", () => {
    const quiet = analyse(
      syntheticRecording([], 0.5, -40, 0.003),
      logSweep(FS),
      FS,
    );
    expect(["too_quiet", "no_signal"]).toContain(quiet.problem);
    const loud = syntheticRecording([], 0.5, -90, 8);
    expect(analyse(loud, logSweep(FS), FS).problem).toBe("clipped");
  }, 30000);
});

describe("averaging and calibration", () => {
  it("averages positions by power", () => {
    const avg = powerAverage([
      [0, 10],
      [0, 0],
    ]);
    expect(avg[0]).toBeCloseTo(0, 9);
    expect(avg[1]).toBeCloseTo(10 * Math.log10(5.5), 9);
  });
  it("counts a place close to the speaker like any other", () => {
    const one = RESPONSE_FREQS.map((f) => (f < 100 ? 6 : 0));
    const other = RESPONSE_FREQS.map(() => 0);
    const near = other.map((v) => v + 10);
    const shape = (r: number[]) => normalise(r)[10];
    expect(shape(powerAverage([one, near]))).toBeCloseTo(
      shape(powerAverage([one, other])),
      6,
    );
  });

  it("reads a UMIK calibration file and takes the microphone out", () => {
    const cal = parseCalibration(
      '"Sens Factor =-1.379dB, SERNO: 7000000"\n10.054 -3.2\n20 -1.0\n1000 0\n20000 2.5 0.3\n',
    );
    expect(cal).toEqual([
      [10.054, -3.2],
      [20, -1],
      [1000, 0],
      [20000, 2.5],
    ]);
    expect(calibrationAt(cal, Math.sqrt(20 * 1000))).toBeCloseTo(-0.5, 6);
    expect(applyCalibration([0, 0], cal, [20, 20000])).toEqual([1, -2.5]);
  });
});

describe("the speaker's own DSP", () => {
  it("is modelled for EQ, tone and cuts, and names what it cannot model", () => {
    const freqs = [50, 1000];
    const r = dspResponse(
      {
        enabled: true,
        input_gain: 0,
        output_gain: 0,
        filters: [
          {
            type: DSPFilterType.PARAMETRIC_EQ,
            enabled: true,
            preamp: -3,
            per_channel_preamp: {},
            bands: [
              {
                frequency: 50,
                q: 1,
                gain: 6,
                type: ParametricEQBandType.PEAK,
                enabled: true,
                channel: AudioChannel.ALL,
              },
            ],
          },
          {
            type: DSPFilterType.HIGH_LOW_PASS,
            enabled: true,
            mode: HighLowPassMode.HIGH_PASS,
            frequency: 30,
            slope: 24,
            channel: AudioChannel.ALL,
          },
          { type: DSPFilterType.GAIN, enabled: true, gain: -6 },
          {
            type: DSPFilterType.COMPRESSOR,
            enabled: true,
            threshold: -18,
            ratio: 2,
            attack: 20,
            release: 250,
            knee: 9,
            makeup: 0,
          },
        ],
      },
      freqs,
    );
    expect(r.db[0]).toBeCloseTo(
      6 + bandResponse({ ...newBand(30, "HP"), slope: 24 }, [50])[0],
      1,
    );
    expect(Math.abs(r.db[1])).toBeLessThan(0.2);
    expect(r.unknown).toEqual([DSPFilterType.COMPRESSOR]);
    expect(
      dspResponse(
        { enabled: false, input_gain: 0, output_gain: 0, filters: [] },
        freqs,
      ).db,
    ).toEqual([0, 0]);
  });
});

describe("auto fit", () => {
  const measured = normalise(
    RESPONSE_FREQS.map((f) =>
      ROOM.reduce((s, b) => s + bandResponse(b, [f])[0], 0),
    ),
  );

  it("cuts the room's peaks, boosts little, never below the speaker's limit, max 10 bands", () => {
    const fit = autoFit(measured, { kind: "flat", knownMic: true });
    expect(fit.bands.length).toBeGreaterThan(0);
    expect(fit.bands.length).toBeLessThanOrEqual(10);
    for (const b of fit.bands) {
      if (b.freq <= 500) expect(b.gain).toBeLessThanOrEqual(3);
      else expect(Math.abs(b.gain)).toBeLessThanOrEqual(3);
      if (b.gain > 0) expect(b.freq).toBeGreaterThanOrEqual(fit.lowerLimit);
    }
    // the 45 Hz room mode gets a cut
    expect(
      fit.bands.some(
        (b) => b.gain < -3.5 && Math.abs(Math.log2(b.freq / 45)) < 0.25,
      ),
    ).toBe(true);
    // what is too loud in the room range goes down; dips are only filled a little
    const room = RESPONSE_FREQS.map((f, i) =>
      f >= fit.lowerLimit && f <= 500 ? i : -1,
    ).filter((i) => i >= 0);
    const worstLoud = (r: number[]) =>
      Math.max(...room.map((i) => r[i] - fit.target[i]));
    expect(worstLoud(fit.predicted)).toBeLessThan(worstLoud(measured) / 3);
    const rms = (r: number[]) =>
      Math.sqrt(
        room.reduce((s, i) => s + (r[i] - fit.target[i]) ** 2, 0) / room.length,
      );
    expect(rms(fit.predicted)).toBeLessThan(rms(measured) * 0.7);
  });

  it("knows the speaker's lower limit and the target curves", () => {
    expect(lowerLimit(measured)).toBeGreaterThan(28);
    expect(lowerLimit(measured)).toBeLessThan(45);
    const house = targetCurve({ kind: "house" }, [30, 1000, 16000]);
    expect(house[0]).toBeGreaterThan(3);
    expect(Math.abs(house[1])).toBeLessThan(0.5);
    expect(house[2]).toBeLessThan(-1.5);
    expect(targetCurve({ kind: "custom", bass: 0, treble: 0 }, [30])).toEqual([
      0,
    ]);
  });
});
