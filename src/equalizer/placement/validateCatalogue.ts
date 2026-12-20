// What an entry of speakers.json must hold. Used by the test, so a mistake in a new speaker
// is found before it is shipped. Claude AI, 2026-12-20.
import { CONFIDENCES, SPEAKER_TYPES, STEP_FOCUSES } from "./catalogue";

type Raw = Record<string, unknown>;
const PORTS = ["rear", "front", "down", "none", null];
const CORNERS = ["avoid", "ok", "good"];
const TEXTS = [
  "listeningDistance",
  "toeIn",
  "height",
  "orientation",
  "surface",
  "behindSpeaker",
  "roomTreatment",
];
const RANGES = ["rearWallCm", "sideWallCm", "betweenSpeakersCm", "listeningCm"];

const record = (v: unknown): Raw =>
  v && typeof v === "object" ? (v as Raw) : {};
const isText = (v: unknown) => typeof v === "string" && v.trim().length > 0;
const isNumber = (v: unknown): v is number =>
  typeof v === "number" && Number.isFinite(v);
const isLocal = (v: unknown) => isText(record(v).en) && isText(record(v).da);
const among = (list: readonly unknown[], v: unknown) => list.includes(v);

/** What is wrong with the catalogue, one line each; empty when nothing is. */
export function catalogueProblems(data: unknown): string[] {
  if (!Array.isArray(data)) return ["the catalogue is not a list"];
  const problems: string[] = [];
  const ids = new Set<string>();
  for (const entry of data.map(record)) {
    const id = String(entry.id ?? "(no id)");
    const check = (ok: boolean, what: string) => {
      if (!ok) problems.push(`${id}: ${what}`);
    };
    const texts = (name: string, v: unknown, min: number, max: number) => {
      const list = Array.isArray(v) ? v : [];
      check(
        list.length >= min && list.length <= max,
        `${name} needs ${min}-${max} items`,
      );
      list.forEach((x, i) =>
        check(isLocal(x), `${name}[${i}] needs en and da`),
      );
    };
    const range = (name: string, v: unknown) => {
      if (v === null) return;
      const r = record(v);
      check(isNumber(r.min), `${name}.min must be set when a range is given`);
      for (const k of ["ideal", "max"])
        check(r[k] === null || isNumber(r[k]), `${name}.${k} number or null`);
      const order = [r.min, r.ideal, r.max].filter(isNumber);
      check(
        order.every((x, i) => !i || x >= order[i - 1]),
        `${name} is not min <= ideal <= max`,
      );
    };

    check(/^[a-z0-9-]+$/.test(id), "bad id");
    check(!ids.has(id), "id used twice");
    ids.add(id);
    const general = entry.general === true;
    check(general || isText(entry.brand), "brand missing");
    check(isText(entry.model) || isLocal(entry.model), "model missing");
    check(among(SPEAKER_TYPES, entry.type), `bad type ${entry.type}`);
    check(typeof entry.pair === "boolean", "pair must be true or false");
    const match = record(entry.match);
    const models = Array.isArray(match.models) ? match.models : [];
    check(models.every(isText), "match.models must be texts");
    check(general || models.length > 0, "match.models is empty");
    check(match.note === null || isLocal(match.note), "match.note");
    const size = record(entry.sizeCm);
    check(
      entry.sizeCm === null || (isNumber(size.width) && isNumber(size.depth)),
      "sizeCm needs width and depth, or null",
    );

    const sound = record(entry.sound);
    for (const k of ["lowestUsefulHz", "crossoverHz", "spreadDeg"]) {
      const v = sound[k];
      check(
        v === null || (isNumber(v) && v > 0),
        `sound.${k} must be a number or null`,
      );
    }
    const response = sound.responseHz;
    check(
      response === null ||
        (Array.isArray(response) &&
          response.length === 2 &&
          response.every(isNumber) &&
          response[0] < response[1]),
      "sound.responseHz must be [low, high] or null",
    );
    check(among(PORTS, sound.port), "bad sound.port");
    check(isLocal(sound.dispersion), "sound.dispersion missing");
    check(Array.isArray(sound.knownTraits), "sound.knownTraits must be a list");

    const placement = record(entry.placement);
    for (const k of RANGES) range(`placement.${k}`, placement[k]);
    for (const k of TEXTS)
      check(
        placement[k] === null || isLocal(placement[k]),
        `placement.${k} needs en and da, or null`,
      );
    check(among(CORNERS, placement.corner), "bad placement.corner");
    check(typeof placement.torchCheck === "boolean", "placement.torchCheck");

    texts("steps", entry.steps, 3, 6);
    for (const s of Array.isArray(entry.steps) ? entry.steps.map(record) : [])
      check(among(STEP_FOCUSES, s.focus), `bad step focus ${s.focus}`);
    texts("mistakes", entry.mistakes, 1, 3);
    texts("eqAdvice", entry.eqAdvice, 1, 99);
    check(among(CONFIDENCES, entry.confidence), "bad confidence");
    for (const [k, v] of Object.entries(record(entry.fieldConfidence)))
      check(among(CONFIDENCES, v), `bad fieldConfidence.${k}`);

    const sources = Array.isArray(entry.sources)
      ? entry.sources.map(record)
      : [];
    check(sources.length > 0, "sources missing");
    const sourceIds = sources.map((s) => s.id);
    for (const s of sources) {
      check(isText(s.id) && isText(s.title) && isText(s.what), "source texts");
      check(
        s.url === null
          ? s.id === "general-acoustics"
          : /^https?:\/\//.test(String(s.url)),
        `source ${s.id} has a bad url`,
      );
    }
    for (const [, cited] of JSON.stringify(sound.knownTraits ?? []).matchAll(
      /\[([a-z0-9-]+)\]/g,
    ))
      check(sourceIds.includes(cited), `unknown source ${cited}`);
    if (entry.type === "open-baffle") {
      const note = record(sound.baffleNote);
      check(
        isText(note.rule) && isNumber(note.factor) && note.factor > 0,
        "an open baffle needs sound.baffleNote",
      );
      check(sourceIds.includes(note.source), "baffleNote source");
    }
  }
  return problems;
}
