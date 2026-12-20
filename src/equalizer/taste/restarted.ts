// The server restarts the music for every change of the sound: waits for it, and says how long
// the break was, ms. Claude AI, 2026-12-20.
/** How long a restart may take to show, and to come back. */
const SETTLE_MS = 1200;
const RESTART_TIMEOUT_MS = 12_000;
const POLL_MS = 100;
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export async function restarted(
  playing: () => boolean,
  wanted: () => boolean,
): Promise<number> {
  const began = Date.now();
  let quiet = false;
  while (!quiet && wanted() && Date.now() - began < SETTLE_MS) {
    await wait(POLL_MS);
    quiet = !playing();
  }
  while (!playing() && wanted() && Date.now() - began < RESTART_TIMEOUT_MS)
    await wait(POLL_MS);
  return Date.now() - began;
}
