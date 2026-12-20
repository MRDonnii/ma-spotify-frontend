// The microphone of the measuring dialog: choosing it, its level and closing it again.
// Claude AI, 2026-12-20.
import { onBeforeUnmount, ref, shallowRef, watch } from "vue";
import {
  listMics,
  micProblem,
  openMic,
  type MicProblem,
  type MicSession,
} from "./recorder";

export function useMicrophone() {
  const mic = shallowRef<MicSession | null>(null);
  const mics = ref<MediaDeviceInfo[]>([]);
  const micId = ref("");
  const opening = ref(false);
  const failed = ref<{ problem: MicProblem; detail: string } | null>(null);
  const level = ref({ rms: -120, peak: -120 });
  let frame = 0;
  /** counts up when the microphone is closed or opened again */
  let round = 0;

  function meter() {
    if (mic.value) level.value = mic.value.level();
    frame = requestAnimationFrame(meter);
  }
  async function close() {
    round++;
    cancelAnimationFrame(frame);
    const m = mic.value;
    mic.value = null;
    if (m) await m.close();
  }
  /** Whether it is on afterwards. */
  async function start(): Promise<boolean> {
    opening.value = true;
    failed.value = null;
    let mine = 0;
    try {
      await close();
      mine = ++round;
      const opened = await openMic(micId.value || undefined);
      // closed while the browser asked for permission
      if (mine !== round) {
        await opened.close();
        return false;
      }
      mic.value = opened;
      const found = await listMics();
      if (mine !== round) return false;
      mics.value = found;
      if (!micId.value)
        micId.value =
          mics.value.find((m) => m.label === mic.value?.label)?.deviceId ??
          mics.value[0]?.deviceId ??
          "";
      meter();
      return true;
    } catch (err) {
      failed.value = {
        problem: micProblem(err),
        detail: (err as Error)?.message || String(err),
      };
      return false;
    } finally {
      opening.value = false;
    }
  }
  watch(micId, (id, prev) => {
    if (mic.value && prev && id !== prev) void start();
  });
  onBeforeUnmount(() => void close());

  return { mic, mics, micId, opening, failed, level, start, close };
}
