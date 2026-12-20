// The microphone for room measurements: the phone's or a USB measurement microphone, raw
// (no echo cancellation, noise suppression or gain control), with a level meter and a recorder.
// getUserMedia only works in a secure context (https, or localhost). Claude AI, 2026-11-22.

import { $t } from "@/plugins/i18n";

export const RAW_AUDIO: MediaTrackConstraints = {
  echoCancellation: false,
  noiseSuppression: false,
  autoGainControl: false,
  channelCount: 1,
};

export const micAvailable = () =>
  typeof window !== "undefined" &&
  window.isSecureContext &&
  !!navigator.mediaDevices?.getUserMedia;

/** Why the microphone could not be opened (an i18n key under equalizer.measure.mic_problem). */
export type MicProblem =
  "refused" | "none" | "busy" | "https" | "no_api" | "other";
export function micProblem(
  err: unknown,
  available = micAvailable(),
): MicProblem {
  if (!available) return window.isSecureContext ? "no_api" : "https";
  switch ((err as Error)?.name) {
    case "NotAllowedError":
    case "SecurityError":
      return "refused";
    case "NotFoundError":
    case "OverconstrainedError":
      return "none";
    case "NotReadableError":
    case "AbortError":
      return "busy";
    default:
      return "other";
  }
}

/** A headset's microphone: made for speech, and far from the place that is measured. */
const HEADSET =
  /airpods|buds|headset|hands-?free|bluetooth|jabra|headphone|høretelefon/i;
const SPEECH_RATE = 24_000;
export const isHeadset = (label: string, sampleRate?: number) =>
  HEADSET.test(label) || (sampleRate ?? Infinity) <= SPEECH_RATE;

/** The microphones (names are only known once the browser has been allowed to use one). */
export async function listMics(): Promise<MediaDeviceInfo[]> {
  const devices = await navigator.mediaDevices.enumerateDevices();
  return devices.filter((d) => d.kind === "audioinput");
}

// collects the microphone's samples while recording (runs on the audio thread)
const WORKLET = `
class Collector extends AudioWorkletProcessor {
  constructor() { super(); this.on = false; this.port.onmessage = (e) => { this.on = e.data; }; }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (this.on && ch) this.port.postMessage(ch.slice(0));
    return true;
  }
}
registerProcessor("sp-collector", Collector);
`;

export interface MicSession {
  sampleRate: number;
  label: string;
  /** what the browser says it does to the sound */
  settings?: MediaTrackSettings;
  /** current level: RMS and peak in dBFS */
  level(): { rms: number; peak: number };
  /** records `seconds` of audio */
  record(
    seconds: number,
    onProgress?: (fraction: number) => void,
  ): Promise<Float32Array>;
  /** ends a recording that runs: it fails */
  cancel?(): void;
  /** the phone or browser works on the sound although it was asked not to */
  processed?: boolean;
  headset?: boolean;
  close(): Promise<void>;
}

const TICK_MS = 100;
/** No new samples for this many ticks: the microphone has stopped. */
const STALLED_TICKS = 25;
const LATE_MS = 5000;

const toDb = (v: number) => 20 * Math.log10(Math.max(v, 1e-9));

export async function openMic(deviceId?: string): Promise<MicSession> {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      ...RAW_AUDIO,
      ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
    },
  });
  let ctx: AudioContext | undefined;
  try {
    let source: MediaStreamAudioSourceNode;
    try {
      ctx = new AudioContext({ sampleRate: 48000 });
      source = ctx.createMediaStreamSource(stream);
    } catch {
      // some browsers only run at the device's own rate; the analysis follows it
      await ctx?.close();
      ctx = new AudioContext();
      source = ctx.createMediaStreamSource(stream);
    }
    await ctx.resume();
    return await startSession(stream, ctx, source);
  } catch (err) {
    stream.getTracks().forEach((t) => t.stop());
    if (ctx && ctx.state !== "closed") await ctx.close().catch(() => undefined);
    throw err;
  }
}

async function startSession(
  stream: MediaStream,
  ctx: AudioContext,
  source: MediaStreamAudioSourceNode,
): Promise<MicSession> {
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 2048;
  source.connect(analyser);
  const meter = new Float32Array(analyser.fftSize);

  /** the recording that runs */
  let current: { take(chunk: Float32Array): void; fail(): void } | null = null;
  let sink: AudioNode;
  let toggle: (on: boolean) => void;
  if (ctx.audioWorklet) {
    const url = URL.createObjectURL(
      new Blob([WORKLET], { type: "application/javascript" }),
    );
    await ctx.audioWorklet.addModule(url);
    URL.revokeObjectURL(url);
    const node = new AudioWorkletNode(ctx, "sp-collector", {
      numberOfInputs: 1,
      numberOfOutputs: 1,
      channelCount: 1,
      channelCountMode: "explicit",
    });
    node.port.onmessage = (e: MessageEvent<Float32Array>) => {
      current?.take(e.data);
    };
    toggle = (on) => node.port.postMessage(on);
    sink = node;
  } else {
    // older browsers: the deprecated script processor does the same
    const node = ctx.createScriptProcessor(4096, 1, 1);
    node.onaudioprocess = (e) => {
      current?.take(new Float32Array(e.inputBuffer.getChannelData(0)));
    };
    toggle = () => undefined;
    sink = node;
  }
  // kept silent: the node only has to run, not be heard
  const mute = ctx.createGain();
  mute.gain.value = 0;
  source.connect(sink);
  sink.connect(mute);
  mute.connect(ctx.destination);

  const track = stream.getAudioTracks()[0];
  const settings = track?.getSettings?.() ?? {};
  const lost = () => current?.fail();
  track?.addEventListener?.("ended", lost);
  track?.addEventListener?.("mute", lost);
  return {
    sampleRate: ctx.sampleRate,
    label: track?.label ?? "",
    settings,
    processed: [
      settings.echoCancellation,
      settings.noiseSuppression,
      settings.autoGainControl,
    ].some((v) => v === true),
    headset: isHeadset(track?.label ?? "", settings.sampleRate),
    level() {
      analyser.getFloatTimeDomainData(meter);
      let sum = 0;
      let peak = 0;
      for (const v of meter) {
        sum += v * v;
        peak = Math.max(peak, Math.abs(v));
      }
      return { rms: toDb(Math.sqrt(sum / meter.length)), peak: toDb(peak) };
    },
    record(seconds, onProgress) {
      current?.fail();
      void ctx.resume().catch(() => undefined);
      const total = Math.round(seconds * ctx.sampleRate);
      return new Promise((resolve, reject) => {
        const out = new Float32Array(total);
        let have = 0;
        const deadline = Date.now() + seconds * 1000 + LATE_MS;
        const end = () => {
          clearInterval(timer);
          current = null;
          toggle(false);
        };
        // a locked phone, a call or a pulled plug: the samples just stop
        let seen = 0;
        let still = 0;
        const timer = setInterval(() => {
          onProgress?.(Math.min(1, have / total));
          if (have >= total) {
            end();
            resolve(out);
            return;
          }
          still = have > seen ? 0 : still + 1;
          seen = have;
          if (still >= STALLED_TICKS || Date.now() > deadline) mine.fail();
        }, TICK_MS);
        const mine = {
          take(chunk: Float32Array) {
            out.set(chunk.subarray(0, total - have), have);
            have = Math.min(total, have + chunk.length);
          },
          fail() {
            end();
            reject(new Error($t("equalizer.measure.interrupted")));
          },
        };
        current = mine;
        toggle(true);
      });
    },
    cancel: lost,
    async close() {
      lost();
      stream.getTracks().forEach((t) => t.stop());
      await ctx.close();
    },
  };
}
