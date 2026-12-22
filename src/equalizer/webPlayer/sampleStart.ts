// Lets a browser speaker play its pieces of sound exactly after each other.
//
// Sendspin's web player plays a stream as pieces of about 20 ms, each started at a moment that
// falls between two samples. The browser then works out every sample from its neighbours, which
// takes the treble down (up to 9 dB at 18 kHz, another amount each time playback starts), and it
// has no neighbour at the end of a piece, which clicks 50 times a second. Music hides the clicks;
// a high tone does not, so the end of a room measurement crackles. Started on a sample, the pieces
// come out as they are. Half a sample is 0.01 ms, far below what keeps speakers together.
// Claude AI, 2026-12-22.

/** The nearest moment that is a whole number of samples. */
export const onSample = (seconds: number, sampleRate: number) =>
  Math.round(seconds * sampleRate) / sampleRate;

type Start = AudioBufferSourceNode["start"];

/** `start` for sounds that play as they are: at their own sample rate and speed. */
export function sampleStart(start: Start): Start {
  return function (this: AudioBufferSourceNode, when = 0, offset, duration) {
    const rate = this.context.sampleRate;
    if (this.buffer?.sampleRate === rate && this.playbackRate.value === 1) {
      when = onSample(when, rate);
      if (offset !== undefined) offset = onSample(offset, rate);
    }
    // an argument that is passed counts, also when it is undefined
    if (duration !== undefined) start.call(this, when, offset, duration);
    else if (offset !== undefined) start.call(this, when, offset);
    else start.call(this, when);
  };
}

let done = false;
/** Once for the page; every sound it starts from then on begins on a sample. */
export function startOnSamples(): void {
  if (done || typeof AudioBufferSourceNode === "undefined") return;
  done = true;
  const proto = AudioBufferSourceNode.prototype;
  proto.start = sampleStart(proto.start);
}
