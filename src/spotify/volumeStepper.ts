/** One tap moves the volume this much (percent); on an amplifier that is about 1 dB. */
export const VOLUME_STEP = 1;
/** Holding a button starts repeating after this long, then steps this often. */
export const HOLD_DELAY_MS = 450;
export const HOLD_INTERVAL_MS = 160;
/** One hold moves the volume at most this much; press again to go on. */
export const HOLD_MAX_STEPS = 15;
/** The own target is dropped this long after the last step: by then the player reports it. */
const TARGET_LIFETIME_MS = 2000;

/** Steps a volume from its own last target rather than from what the player reports: an
 *  amplifier behind Home Assistant reports back late, so quick taps would otherwise all start
 *  from the same old value and be lost. */
export function createVolumeStepper(
  current: () => number,
  send: (volume: number) => void,
  now: () => number = Date.now,
) {
  let target = 0;
  let expires = 0;
  const step = (direction: 1 | -1) => {
    const from = now() < expires ? target : current();
    const next = Math.min(
      100,
      Math.max(0, Math.round(from) + direction * VOLUME_STEP),
    );
    expires = now() + TARGET_LIFETIME_MS;
    target = next;
    if (next !== Math.round(from)) send(next);
  };
  step.reset = () => {
    expires = 0;
  };
  return step;
}
