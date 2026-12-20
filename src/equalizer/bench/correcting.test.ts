// @vitest-environment node
// Corrections made from simulated measurements, judged by what they do to the sound at spots
// on the same seat that were not measured, in the rooms the defects were found with and in a
// second set. Claude AI, 2026-12-20.
import { beforeAll, describe, expect, it, vi } from "vitest";
import {
  autoFit,
  lowerLimit,
  measuredEq,
  targetCurve,
  type FitResult,
} from "../measure/autofit";
import { checkScore } from "../measure/check";
import { analogDb, ROOMS } from "./acoustics";
import {
  ALL_SPEAKERS,
  eqDb,
  FREQS,
  HOUSE,
  judge,
  mean,
  measured,
  meanIn,
  SETS,
  minus,
  seat,
  level,
  powerMean,
  scene,
  within,
  type MicName,
  type RoomName,
  type SpeakerName,
  type Verdict,
} from "./judge";

// a busy machine may take its time
vi.setConfig({ testTimeout: 30_000 });

const ROOM_NAMES = Object.keys(ROOMS) as RoomName[];
const bandsOf = (fit: FitResult) =>
  fit.protect ? [fit.protect, ...fit.bands] : fit.bands;

const made = new Map<string, FitResult>();
function correct(
  room: RoomName,
  speaker: SpeakerName,
  mic: MicName,
  maxHz = 1000,
) {
  const key = [room, speaker, mic, maxHz].join();
  if (!made.has(key))
    made.set(
      key,
      autoFit(measured(room, speaker, mic), {
        kind: "house",
        maxHz,
        trusted: [20, 20000],
        knownMic: mic === "flat",
      }),
    );
  return made.get(key)!;
}
interface Case extends Verdict {
  name: string;
}
const judged = (
  speakers: SpeakerName[],
  mic: MicName,
  rooms = ROOM_NAMES,
): Case[] =>
  rooms.flatMap((room) =>
    speakers.map((speaker) => ({
      name: `${room}/${speaker}`,
      ...judge(
        room,
        speaker,
        bandsOf(correct(room, speaker, mic)),
        HOUSE,
        1000,
      ),
    })),
  );
const names = (cases: Case[], bad: (c: Case) => boolean) =>
  cases.filter(bad).map((c) => c.name);

// the rooms take a few seconds on a busy machine
beforeAll(() => {
  for (const room of ROOM_NAMES)
    for (const speaker of ["tiny", "small", "large"] as const)
      scene(room, speaker);
}, 60_000);

describe("a correction", () => {
  it("aims at the room curve it says", () => {
    const diff = minus(targetCurve({ kind: "house" }), HOUSE);
    expect(Math.max(...diff.map(Math.abs))).toBeLessThan(0.001);
  });

  it("never lifts below the speaker's own limit", () => {
    for (const c of judged(["tiny", "small"], "flat"))
      expect(c.belowLimit).toBeLessThan(1);
  });

  it("never lifts a spot the room cancels", () => {
    for (const room of ROOM_NAMES) {
      const own = level(measured(room, "small", "flat"));
      const eq = eqDb(bandsOf(correct(room, "small", "flat")));
      for (const i of within(60, 500)) {
        const around = meanIn(own, FREQS[i] / 1.4, FREQS[i] * 1.4);
        if (own[i] < around - 8) expect(eq[i]).toBeLessThan(1.5);
      }
    }
  });

  it("leaves what it may not touch alone, and stays within 10 bands and 12 dB", () => {
    for (const room of ROOM_NAMES) {
      const fit = correct(room, "small", "phone");
      const eq = eqDb(bandsOf(fit));
      expect(
        Math.max(...within(2500, 12000).map((i) => Math.abs(eq[i]))),
      ).toBeLessThan(0.6);
      expect(fit.bands.length).toBeLessThanOrEqual(10);
      for (const b of fit.bands) {
        expect(b.gain).toBeGreaterThanOrEqual(-12);
        expect(b.gain).toBeLessThanOrEqual(3);
      }
    }
  });

  it("leaves room for its lifts: it cannot clip at any sample rate", () => {
    const fine = Array.from(
      { length: 1500 },
      (_, i) => 10 * 2100 ** (i / 1499),
    );
    for (const room of ROOM_NAMES) {
      const eq = measuredEq(correct(room, "small", "flat"), "speaker");
      for (const fs of [44100, 48000, 96000, 192000])
        expect(
          Math.max(...eqDb(eq.bands, fine, fs)) + eq.preamp,
        ).toBeLessThanOrEqual(0.01);
    }
  });

  it("makes the bass of a speaker whose limit it finds more even where nobody measured", () => {
    const found = judged(["small", "large"], "flat").filter((c) => {
      const [room, speaker] = c.name.split("/") as [RoomName, SpeakerName];
      const limit = lowerLimit(measured(room, speaker, "flat"));
      return limit < ALL_SPEAKERS[speaker].lowest * 1.35;
    });
    expect(found.length).toBeGreaterThan(0);
    expect(mean(found.map((c) => c.after - c.before))).toBeLessThan(0);
  });
});

// The goal itself: on the seat, next to where the microphone was, practically no spot gets
// worse, and the sound is neither thin nor dull. The second set played no part in finding the
// defects above.
describe.each([
  ["the first rooms", SETS[0]],
  ["other rooms, seats and speakers", SETS[1]],
] as const)("in %s", (_, { rooms, speakers }) => {
  beforeAll(() => {
    for (const room of rooms) for (const s of speakers) scene(room, s);
  }, 60_000);
  it.each(["flat", "phone", "soft"] as const)(
    "a %s microphone gives a correction that helps",
    (mic) => {
      const all = judged(speakers, mic, rooms);
      const spots = all.length * 6;
      expect(mean(all.map((c) => c.after - c.before))).toBeLessThan(-0.2);
      // a seat as a whole: none worse by what anyone could hear
      expect(names(all, (c) => c.after > c.before + 0.2)).toEqual([]);
      // single spots on it
      const worse = all.reduce((n, c) => n + 6 - c.better, 0);
      expect(worse / spots).toBeLessThan(0.15);
      // neither thin nor thick
      expect(mean(all.map((c) => c.bodyLeft))).toBeGreaterThan(-1.4);
      expect(mean(all.map((c) => c.bodyLeft))).toBeLessThan(1);
      expect(Math.max(...all.map((c) => c.peak))).toBeLessThan(3.6);
      // what the microphone did not hear is left alone
      if (mic !== "flat")
        expect(Math.min(...all.map((c) => c.deepLoss))).toBeGreaterThan(-5);
    },
  );
});

describe("the check afterwards", () => {
  const boom = (db: number[], gain: number, freq: number) =>
    db.map(
      (v, i) => v + analogDb([{ type: "PK", freq, gain, q: 4 }], FREQS[i]),
    );
  it("sees a bass get more and less even", () => {
    const db = measured("kitchen", "small", "flat");
    expect(checkScore(db, boom(db, 9, 151))!.percent).toBeLessThan(-15);
    expect(checkScore(db, boom(db, -6, 151))!.percent).toBeGreaterThan(8);
  });
  it("hears a boom of a large speaker below a dip", () => {
    const db = measured("hall", "large", "flat");
    expect(checkScore(db, boom(db, 9, 62))!.percent).toBeLessThan(-8);
  });
});

describe("a correction that once went wrong", () => {
  // A dip of the room at 80-105 Hz was taken for the end of the speaker's bass. Booming notes
  // below it were then left alone, and the low cut that is to spare the speaker took up to
  // 18 dB of bass the speaker plays well.
  it("finds where the speaker stops, not where the room has a dip", () => {
    const wrong = ROOM_NAMES.flatMap((room) =>
      (["small", "large"] as const)
        .filter(
          (s) =>
            lowerLimit(measured(room, s, "flat")) >
            Math.max(45, ALL_SPEAKERS[s].lowest * 1.35),
        )
        .map((s) => `${room}/${s}`),
    );
    expect(wrong).toEqual([]);
  });
  it("does not take the deep bass from a large speaker", () => {
    expect(names(judged(["large"], "flat"), (c) => c.belowLimit < -6)).toEqual(
      [],
    );
  });
  it("does not take the deep bass because a phone does not hear it", () => {
    expect(
      ROOM_NAMES.filter((r) => correct(r, "large", "phone").protect !== null),
    ).toEqual([]);
  });
  it("brings most seats closer to the target, never much further", () => {
    const all = judged(["small", "large"], "flat");
    expect(names(all, (c) => c.after > c.before + 1)).toEqual([]);
    expect(names(all, (c) => c.after > c.before).length).toBeLessThanOrEqual(1);
  });
  // Too loud counted three times as much as too quiet, so 100-400 Hz went missing.
  it("does not make the sound thin", () => {
    const all = judged(["small", "large"], "flat");
    expect(mean(all.map((c) => c.bodyLeft))).toBeGreaterThan(-1);
  });

  // a 4 dB bump of the phone's own at 225 Hz cannot be told from the room without a reference;
  // it once took another dB on top of what the room took
  it("cuts little of what the phone itself adds", () => {
    const left = (mic: MicName) =>
      mean(
        SETS.flatMap(({ rooms, speakers }) =>
          judged(speakers, mic, rooms).map((c) => c.bodyLeft),
        ),
      );
    expect(left("boxy")).toBeGreaterThan(-1.5);
    expect(left("flat") - left("boxy")).toBeLessThan(0.9);
  });
});

it("the simulated seats are uneven the way real ones are", () => {
  for (const room of ROOM_NAMES) {
    const s = level(powerMean(seat(room, "large")));
    const bass = within(30, 200).map((i) => s[i]);
    const swing = Math.max(...bass) - Math.min(...bass);
    expect(swing).toBeGreaterThan(8);
    expect(swing).toBeLessThan(40);
  }
});
