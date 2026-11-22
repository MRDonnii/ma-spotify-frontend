// The microphone for room measurements: the phone's or a USB measurement microphone, raw
// (no echo cancellation, noise suppression or gain control), with a level meter and a recorder.
// getUserMedia only works in a secure context (https, or localhost). Claude AI, 2026-11-22.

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
  /** current level: RMS and peak in dBFS */
  level(): { rms: number; peak: number };
  /** records `seconds` of audio */
  record(
    seconds: number,
    onProgress?: (fraction: number) => void,
  ): Promise<Float32Array>;
  close(): Promise<void>;
}

const toDb = (v: number) => 20 * Math.log10(Math.max(v, 1e-9));

export async function openMic(deviceId?: string): Promise<MicSession> {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      ...RAW_AUDIO,
      ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
    },
  });
  let ctx: AudioContext;
  try {
    ctx = new AudioContext({ sampleRate: 48000 });
  } catch {
    // some browsers only run at the device's own rate; the analysis follows it
    ctx = new AudioContext();
  }
  await ctx.resume();
  const source = ctx.createMediaStreamSource(stream);
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 2048;
  source.connect(analyser);
  const meter = new Float32Array(analyser.fftSize);

  let chunks: Float32Array[] = [];
  let recording = false;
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
      if (recording) chunks.push(e.data);
    };
    toggle = (on) => node.port.postMessage(on);
    sink = node;
  } else {
    // older browsers: the deprecated script processor does the same
    const node = ctx.createScriptProcessor(4096, 1, 1);
    node.onaudioprocess = (e) => {
      if (recording)
        chunks.push(new Float32Array(e.inputBuffer.getChannelData(0)));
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
  return {
    sampleRate: ctx.sampleRate,
    label: track?.label ?? "",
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
      chunks = [];
      recording = true;
      toggle(true);
      const total = Math.round(seconds * ctx.sampleRate);
      return new Promise((resolve) => {
        const timer = setInterval(() => {
          const have = chunks.reduce((s, c) => s + c.length, 0);
          onProgress?.(Math.min(1, have / total));
          if (have < total) return;
          clearInterval(timer);
          recording = false;
          toggle(false);
          const out = new Float32Array(total);
          let o = 0;
          for (const c of chunks) {
            if (o >= total) break;
            out.set(c.subarray(0, Math.min(c.length, total - o)), o);
            o += c.length;
          }
          chunks = [];
          resolve(out);
        }, 100);
      });
    },
    async close() {
      recording = false;
      stream.getTracks().forEach((t) => t.stop());
      await ctx.close();
    },
  };
}
