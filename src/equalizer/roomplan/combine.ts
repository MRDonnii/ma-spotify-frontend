// One clear story from what was measured and what the room looks like. What was measured wins:
// the surfaces then explain it, or are said not to show the whole picture. Claude AI, 2026-12-20.
import type { Advice } from "./advice";
import { MAX_ADVICE } from "./advice";
import { decayWord, type Decay, type DecayWord } from "./decay";
import type { SurfaceVerdict } from "./surfaces";

const KEY = "equalizer.roomplan.sound";

export interface SoundMessage {
  textKey: string;
  textArgs: string[];
}
export interface RoomSound {
  /** null: not measured, or the recording could not tell */
  word: DecayWord | null;
  /** to be shown in this order */
  messages: SoundMessage[];
  /** what may help, without anything that would make a dampened room duller */
  advice: Advice[];
}

/** `decay` is null when nothing was measured; `surfaces` when nothing was filled in. */
export function roomSound(input: {
  decay: Pick<Decay, "seconds" | "doubleSlope"> | null;
  surfaces: SurfaceVerdict | null;
  /** m³, when the room was drawn */
  volume?: number;
  /** all of it (allAdvice): what does not fit is left out before the three best are taken */
  advice?: Advice[];
  /** for the decimal sign */
  locale?: string;
}): RoomSound {
  const { decay, surfaces, volume, advice = [], locale } = input;
  const messages: SoundMessage[] = [];
  const say = (key: string, ...textArgs: string[]) =>
    messages.push({ textKey: `${KEY}.${key}`, textArgs });
  const seconds = decay?.seconds ?? null;
  const word = seconds === null ? null : decayWord(seconds, volume);
  const looks = surfaces?.hardness ?? null;

  if (word !== null) {
    say(
      `measured.${word}`,
      seconds!.toLocaleString(locale, {
        minimumFractionDigits: 1,
        maximumFractionDigits: 1,
      }),
    );
    if (looks) say(`together.${word}_${looks}`);
    if (decay!.doubleSlope) say("double_slope");
  } else {
    if (decay) say("not_measured");
    if (looks) say(`looks.${looks}`);
    else if (surfaces) say("looks.unknown");
    if (looks && !surfaces!.sure) say("looks.unsure");
  }
  if (word === "rings" || (word === null && looks === "hard")) say("eq_cannot");
  return {
    word,
    messages,
    advice: advice
      .filter(
        (a) =>
          !(
            a.dampens &&
            (word === "dampened" || (word === null && looks === "soft"))
          ),
      )
      // a room measured as normal needs nothing general to make it softer
      .filter((a) => !(a.kind === "soften" && word === "normal"))
      .slice(0, MAX_ADVICE),
  };
}
