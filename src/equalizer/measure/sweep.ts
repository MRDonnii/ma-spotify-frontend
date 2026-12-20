// The measurement signal: an exponential (Farina) log sweep. The same function makes the WAV in
// public/ that the speaker plays and the reference the recording is deconvolved with, so the
// two are the same signal at any sample rate. Claude AI, 2026-11-22.

export const SWEEP = {
  f1: 20,
  f2: 20000,
  /** seconds of sweep */
  seconds: 9,
  /** seconds of silence before and after it in the file. The tail makes the file outlast the
   *  recording (RECORD_SECONDS_SLOW): when the file ends, the queue plays on with music. */
  leadIn: 1,
  tail: 16,
  /** peak level, dBFS */
  levelDb: -12,
  /** fades, seconds (the low end is slow, so its fade is longer) */
  fadeIn: 0.15,
  fadeOut: 0.02,
} as const;

/** The file the speaker plays, served by Music Assistant's web server next to the app. In
 *  assets/ the server picks up a new file without a restart; a changed sweep needs a new name,
 *  as the length of the old one may be cached. */
export const SWEEP_FILE = "assets/room-sweep-48k-26s.wav";
export const SWEEP_FILE_RATE = 48000;

/** A silent file that starts a speaker's session (see wake.ts). Long enough for a slow speaker
 *  to start and chime before it is paused, short enough not to keep anyone waiting if it is
 *  ever played to its end. */
export const SILENCE = {
  file: "assets/room-silence-20s.wav",
  rate: 8000,
  seconds: 20,
} as const;

/** The sweep itself (no silence) at a sample rate. */
export function logSweep(fs: number): Float64Array {
  const { f1, f2, seconds, levelDb, fadeIn, fadeOut } = SWEEP;
  const n = Math.round(seconds * fs);
  const L = seconds / Math.log(f2 / f1);
  const amp = Math.pow(10, levelDb / 20);
  const out = new Float64Array(n);
  const inLen = Math.round(fadeIn * fs);
  const outLen = Math.round(fadeOut * fs);
  for (let i = 0; i < n; i++) {
    const t = i / fs;
    let w = 1;
    if (i < inLen) w = 0.5 - 0.5 * Math.cos((Math.PI * i) / inLen);
    else if (i >= n - outLen)
      w = 0.5 - 0.5 * Math.cos((Math.PI * (n - 1 - i)) / outLen);
    out[i] = amp * w * Math.sin(2 * Math.PI * f1 * L * (Math.exp(t / L) - 1));
  }
  return out;
}

/** The whole file content: silence, sweep, silence. */
export function sweepSignal(fs: number): Float64Array {
  const sweep = logSweep(fs);
  const lead = Math.round(SWEEP.leadIn * fs);
  const out = new Float64Array(
    lead + sweep.length + Math.round(SWEEP.tail * fs),
  );
  out.set(sweep, lead);
  return out;
}

/** A mono 16-bit PCM WAV (no tags, so Music Assistant treats it as a sound effect and
 *  plays it without volume normalization). */
export function encodeWav16(samples: Float64Array, fs: number): Uint8Array {
  const dataBytes = samples.length * 2;
  const buf = new ArrayBuffer(44 + dataBytes);
  const v = new DataView(buf);
  const str = (o: number, s: string) => {
    for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i));
  };
  str(0, "RIFF");
  v.setUint32(4, 36 + dataBytes, true);
  str(8, "WAVE");
  str(12, "fmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, fs, true);
  v.setUint32(28, fs * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  str(36, "data");
  v.setUint32(40, dataBytes, true);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    v.setInt16(44 + i * 2, Math.round(s * 32767), true);
  }
  return new Uint8Array(buf);
}

/** Samples of a mono 16-bit PCM WAV (for tests and the fake microphone). */
export function decodeWav16(bytes: Uint8Array): {
  fs: number;
  samples: Float64Array;
} {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const fs = v.getUint32(24, true);
  const n = v.getUint32(40, true) / 2;
  const samples = new Float64Array(n);
  for (let i = 0; i < n; i++) samples[i] = v.getInt16(44 + i * 2, true) / 32767;
  return { fs, samples };
}
