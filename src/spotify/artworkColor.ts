import { ref, watch, type Ref } from "vue";

/** Fallback when the artwork can't be read (no image, CORS, decode error). */
export const DEFAULT_ARTWORK_COLOR = "#535353";

const SAMPLE_SIZE = 24;
const MIN_LIGHTNESS = 0.18;
const MAX_LIGHTNESS = 0.42;
const cache = new Map<string, string>();

/** Pure: average the saturated-ish pixels of an RGBA buffer and clamp the
 *  result to a lightness range that white text stays readable on. */
export function colorFromPixels(data: Uint8ClampedArray): string {
  let r = 0;
  let g = 0;
  let b = 0;
  let weightSum = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3]! < 128) continue;
    const pr = data[i]!;
    const pg = data[i + 1]!;
    const pb = data[i + 2]!;
    const max = Math.max(pr, pg, pb);
    const min = Math.min(pr, pg, pb);
    // colourful pixels speak for the artwork more than greys and black bars
    const weight = 1 + ((max - min) / 255) * 6;
    r += pr * weight;
    g += pg * weight;
    b += pb * weight;
    weightSum += weight;
  }
  if (!weightSum) return DEFAULT_ARTWORK_COLOR;
  return clampLightness(r / weightSum, g / weightSum, b / weightSum);
}

function clampLightness(r: number, g: number, b: number): string {
  const max = Math.max(r, g, b) / 255;
  const min = Math.min(r, g, b) / 255;
  const lightness = (max + min) / 2;
  let scale = 1;
  if (lightness > MAX_LIGHTNESS) scale = MAX_LIGHTNESS / lightness;
  else if (lightness < MIN_LIGHTNESS && lightness > 0)
    scale = MIN_LIGHTNESS / lightness;
  const hex = (v: number) =>
    Math.round(Math.min(255, v * scale))
      .toString(16)
      .padStart(2, "0");
  return `#${hex(r)}${hex(g)}${hex(b)}`;
}

/** Dominant colour of an image, sampled on a tiny canvas and cached by URL. */
export function loadArtworkColor(url: string): Promise<string> {
  const cached = cache.get(url);
  if (cached) return Promise.resolve(cached);
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.decoding = "async";
    img.onload = () => {
      let color = DEFAULT_ARTWORK_COLOR;
      try {
        const canvas = document.createElement("canvas");
        canvas.width = SAMPLE_SIZE;
        canvas.height = SAMPLE_SIZE;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (ctx) {
          ctx.drawImage(img, 0, 0, SAMPLE_SIZE, SAMPLE_SIZE);
          color = colorFromPixels(
            ctx.getImageData(0, 0, SAMPLE_SIZE, SAMPLE_SIZE).data,
          );
        }
      } catch {
        // a tainted canvas (artwork served without CORS) keeps the fallback
      }
      cache.set(url, color);
      resolve(color);
    };
    img.onerror = () => resolve(DEFAULT_ARTWORK_COLOR);
    img.src = url;
  });
}

/** Reactive dominant colour of the artwork at `url`. */
export function useArtworkColor(url: Ref<string | undefined>) {
  const color = ref(DEFAULT_ARTWORK_COLOR);
  watch(
    url,
    async (value) => {
      if (!value) {
        color.value = DEFAULT_ARTWORK_COLOR;
        return;
      }
      const result = await loadArtworkColor(value);
      if (url.value === value) color.value = result;
    },
    { immediate: true },
  );
  return color;
}
