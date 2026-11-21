// Import and export of Equalizer APO / Peace / Room EQ Wizard / AutoEQ text, read the way
// Equalizer APO reads it. Ported from the user's own desktop EQ (Claude AI, 2026-11-22).
import { addGraphic, bwToQ, expandBands, parseGraphic } from "./biquad";
import {
  newBand,
  typeHasGain,
  type EqBand,
  type EqBandType,
  type EqEar,
  type EqModel,
} from "./model";

/** A line that was not imported, with the reason as an i18n key under spotify.eq.skip. */
export interface SkippedLine {
  line: string;
  reason: string;
  args?: string[];
}

export interface ApoImport {
  model: EqModel;
  skipped: SkippedLine[];
}

type ApoType = EqBandType | "LS" | "HS";

// Equalizer APO's filter names (BiQuadFilterFactory.cpp); LS/HS become LSC/HSC below.
const APO_TYPES: Record<string, ApoType> = {
  PK: "PK",
  PEQ: "PK",
  MODAL: "PK",
  LP: "LP",
  LPQ: "LP",
  HP: "HP",
  HPQ: "HP",
  BP: "BP",
  LS: "LS",
  HS: "HS",
  LSC: "LSC",
  HSC: "HSC",
  NO: "NO",
  AP: "AP",
};

// Commands that are not imported: the reason is spotify.eq.skip.cmd_<name>.
const KNOWN_COMMANDS = new Set([
  "copy",
  "delay",
  "convolution",
  "vstplugin",
  "include",
  "stage",
  "if",
  "elseif",
  "else",
  "endif",
  "eval",
  "loudnesscorrection",
]);

const round = (v: number, d: number) => Math.round(v * 10 ** d) / 10 ** d;

/** Fc as Equalizer APO reads it, including Room EQ Wizard's "1.000" = 1000 Hz. */
function apoFreq(text: string): number {
  const s = text.replace(/ /g, "");
  let f = parseFloat(s);
  if (s.length >= 5 && !/[eE]/.test(s) && s[s.length - 4] === ".") f *= 1000;
  return f;
}

interface ShelfInput {
  type: "LS" | "HS" | "LSC" | "HSC";
  freq: number;
  gain: number;
  q?: number | null;
  slope?: number | null;
}

/** Equalizer APO's shelf (LS/HS with corner frequency, LSC/HSC with centre frequency, Q or
 *  slope in dB) as the same filter written as LSC/HSC with centre frequency and Q. */
export function apoShelf({
  type,
  freq,
  gain,
  q = null,
  slope = null,
}: ShelfInput): Pick<EqBand, "type" | "freq" | "gain" | "q"> | null {
  const center = type === "LSC" || type === "HSC";
  const low = type === "LS" || type === "LSC";
  const A = Math.pow(10, gain / 40);
  // no Q and no slope: S 0.9 at the centre (Equalizer APO's default)
  let isS = true;
  let val = 0.9;
  let corner = false;
  if (slope != null) {
    val = slope / 12;
    corner = !center;
  } else if (q != null) {
    isS = false;
    val = q;
    corner = !center;
  }
  let outQ = val;
  let s = val;
  if (isS) {
    const r = (A + 1 / A) * (1 / val - 1) + 2;
    if (!(r > 0)) return null;
    outQ = 1 / Math.sqrt(r);
  } else {
    s = 1 / ((1 / (val * val) - 2) / (A + 1 / A) + 1);
  }
  let f = freq;
  if (corner) {
    const factor = Math.pow(10, Math.abs(gain) / 80 / s);
    f = low ? f * factor : f / factor;
  }
  return { type: low ? "LSC" : "HSC", freq: f, gain, q: outQ };
}

const shorten = (line: string) =>
  line.length > 90 ? `${line.slice(0, 87)}…` : line;

/** Parses Equalizer APO / Peace / AutoEQ / Room EQ Wizard text. Everything that is not imported
 *  is listed in `skipped`, so nothing disappears silently. */
export function parseApoConfig(text: string): ApoImport {
  const model: EqModel = { enabled: true, preamp: 0, bands: [] };
  const skipped: SkippedLine[] = [];
  const skip = (line: string, reason: string, args?: string[]) =>
    skipped.push({ line: shorten(line), reason, ...(args ? { args } : {}) });
  let device: string | null = null;
  let stopped = false;
  // after "Channel: L" the filters are for the left ear only
  let ear: "all" | EqEar | "skip" = "all";
  for (const rawLine of text.replace(/^﻿/, "").split(/\r?\n/)) {
    const line = rawLine.replace(/#.*/, "").trim();
    if (!line) continue;
    const cmd = line.match(/^([A-Za-z]+)\s*\d*\s*:\s*(.*)$/);
    if (!cmd) continue;
    const name = cmd[1].toLowerCase();
    const rest = cmd[2];
    if (name === "device") {
      // configs can hold one section per output device; only the first one is imported
      if (
        device !== null &&
        rest.trim() !== device &&
        (model.bands.length || model.preamp)
      ) {
        if (!stopped) skip(line, "multiple_devices");
        stopped = true;
      }
      device ??= rest.trim();
      continue;
    }
    if (stopped) continue;
    if (name === "channel") {
      const words = rest.toUpperCase().split(/\s+/).filter(Boolean);
      const set = new Set(
        words.map((w) => ({ "1": "L", "2": "R" })[w as "1" | "2"] ?? w),
      );
      if (set.has("ALL") || (set.has("L") && set.has("R") && set.size === 2)) {
        ear = "all";
      } else if (set.size === 1 && (set.has("L") || set.has("R"))) {
        ear = [...set][0] as EqEar;
      } else {
        ear = "skip";
        skip(line, "other_channels");
      }
      continue;
    }
    if (ear === "skip") continue;
    if (name === "preamp") {
      const pre = rest.replace(/,/g, ".").match(/^([-+0-9.eE]+)\s*dB/i);
      if (!pre) {
        skip(line, "unreadable_value");
      } else if (ear === "all") {
        model.preamp = round(model.preamp + Number(pre[1]), 2);
      } else {
        // a preamp for one ear (balance): MA's EQ has a preamp per channel
        model.earPreamp = {
          ...model.earPreamp,
          [ear]: round((model.earPreamp?.[ear] ?? 0) + Number(pre[1]), 2),
        };
      }
      continue;
    }
    if (name === "graphiceq") {
      if (ear !== "all") {
        skip(line, "graphic_one_ear");
        continue;
      }
      const points = parseGraphic(rest);
      if (points.length) model.graphic = addGraphic(model.graphic, points);
      else skip(line, "unreadable_value");
      continue;
    }
    if (name !== "filter") {
      if (KNOWN_COMMANDS.has(name)) skip(line, `cmd_${name}`, [cmd[1]]);
      else skip(line, "unknown_command", [cmd[1]]);
      continue;
    }
    const p = rest.replace(/,/g, ".");
    const tm = p.match(/^\s*(ON|OFF)\s+([A-Za-z]+)/i);
    if (!tm) {
      skip(line, "unreadable_filter");
      continue;
    }
    if (/^none$/i.test(tm[2])) continue;
    const apoType = APO_TYPES[tm[2].toUpperCase()];
    if (!apoType) {
      skip(line, "unknown_type", [tm[2]]);
      continue;
    }
    const after = p.slice(tm[0].length);
    const fc = after.match(/\s+Fc\s*([-+0-9.eE ]+)\s*(k?)H\s*z/i);
    if (!fc) {
      skip(line, "missing_fc");
      continue;
    }
    const freq = apoFreq(fc[1]) * (fc[2] ? 1000 : 1);
    const gainM = after.match(/\s+Gain\s*([-+0-9.eE]+)\s*dB/i);
    const qM = after.match(/\s+Q\s*([-+0-9.eE]+)/i);
    const bwM = after.match(/\s+BW\s+Oct\s*([-+0-9.eE]+)/i);
    const slopeM = after.match(/^\s*([-+0-9.eE]+)\s*dB/i);
    const gain = gainM ? Number(gainM[1]) : 0;
    const shelf =
      apoType === "LS" ||
      apoType === "HS" ||
      apoType === "LSC" ||
      apoType === "HSC";
    const hasGain = shelf || apoType === "PK";
    if (hasGain && !gainM) {
      skip(line, "missing_gain");
      continue;
    }
    let band: Pick<EqBand, "type" | "freq" | "gain" | "q"> | null;
    if (shelf) {
      const q = qM ? Number(qM[1]) : null;
      band = apoShelf({
        type: apoType,
        freq,
        gain,
        q: q || null,
        slope: slopeM ? Number(slopeM[1]) : null,
      });
      if (!band) {
        skip(line, "shelf_too_steep");
        continue;
      }
    } else {
      let q = qM ? Number(qM[1]) : 0;
      if (bwM) q = bwToQ(Number(bwM[1]), freq);
      if (!q) {
        if (apoType === "PK" || apoType === "AP") {
          skip(line, "missing_q");
          continue;
        }
        q = apoType === "NO" ? 30 : Math.SQRT1_2;
      }
      band = { type: apoType, freq, gain: hasGain ? gain : 0, q };
    }
    model.bands.push({
      ...newBand(round(band.freq, 2), band.type),
      gain: round(band.gain, 2),
      q: round(band.q, 4),
      enabled: tm[1].toUpperCase() === "ON",
      ...(ear !== "all" ? { channel: ear } : {}),
    });
  }
  return { model, skipped };
}

const fmt = (n: number, d = 2) => Number(n.toFixed(d)).toString();
const EXPORT_TYPE: Partial<Record<EqBandType, string>> = {
  HP: "HPQ",
  LP: "LPQ",
};

/** The EQ as Equalizer APO text (steep cuts written as their sections). */
export function toApoConfig(model: EqModel): string {
  const lines = [`Preamp: ${fmt(model.preamp, 1)} dB`];
  if (model.graphic?.length) {
    lines.push(
      `GraphicEQ: ${model.graphic.map(([f, g]) => `${fmt(f)} ${fmt(g)}`).join("; ")}`,
    );
  }
  let i = 0;
  const filter = (b: EqBand) => {
    let line = `Filter ${++i}: ${b.enabled ? "ON" : "OFF"} ${EXPORT_TYPE[b.type] ?? b.type} Fc ${fmt(b.freq, 1)} Hz`;
    if (typeHasGain(b.type)) line += ` Gain ${fmt(b.gain, 1)} dB`;
    line += ` Q ${fmt(b.q, 3)}`;
    lines.push(line);
  };
  const bands = expandBands(model.bands);
  bands.filter((b) => !b.channel).forEach(filter);
  for (const ear of ["L", "R"] as EqEar[]) {
    const own = bands.filter((b) => b.channel === ear);
    const pre = model.earPreamp?.[ear];
    if (own.length || pre) {
      lines.push(`Channel: ${ear}`);
      if (pre) lines.push(`Preamp: ${fmt(pre, 1)} dB`);
      own.forEach(filter);
    }
  }
  if (lines.some((l) => l.startsWith("Channel:"))) lines.push("Channel: all");
  return lines.join("\n") + "\n";
}
