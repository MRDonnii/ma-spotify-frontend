// Cast speakers play a chime when a session starts, and it would land in the measurement. So
// the session is started first with a silent file, and kept between the positions by pausing
// instead of stopping: a paused player keeps its session until the server's pause timeout, and
// releases the device about ten seconds after it has gone idle. Claude AI, 2026-12-20.
import { PlaybackState, type Player } from "@/plugins/api/interfaces";

const CAST_DOMAIN = "chromecast";
/** The server releases an idle Cast device after 10 s; with some margin for the sweep to start. */
const IDLE_GRACE_MS = 6000;

/** "required": it plays over Cast. "optional": it can, but another way is the likely one.
 *  "none": it does not chime. */
export type WakeNeed = "required" | "optional" | "none";

/** Whether a speaker chimes when playback starts, from how Music Assistant reaches it.
 *  `preferred` is the output chosen in its settings, `ownDomain` its provider. */
export function wakeNeed(
  player: Pick<Player, "output_protocols" | "active_output_protocol">,
  ownDomain: string | undefined,
  preferred?: string | null,
): WakeNeed {
  const outputs = (player.output_protocols ?? []).filter((o) => o.available);
  if (!outputs.length) return ownDomain === CAST_DOMAIN ? "required" : "none";
  const isCast = (id: string | null, depth = 0): boolean => {
    const o = outputs.find((x) => x.output_protocol_id === id);
    // an output can ride on another one (Sendspin on a Cast speaker)
    return (
      !!o &&
      (o.protocol_domain === CAST_DOMAIN ||
        (depth < 3 && isCast(o.derived_from, depth + 1)))
    );
  };
  if (!outputs.some((o) => isCast(o.output_protocol_id))) return "none";
  const known = (id?: string | null) =>
    outputs.find((o) => o.output_protocol_id === id);
  const likely =
    known(player.active_output_protocol) ??
    known(preferred) ??
    outputs.find((o) => o.is_native) ??
    [...outputs].sort((a, b) => a.priority - b.priority)[0];
  return isCast(likely.output_protocol_id) ? "required" : "optional";
}

/** Whether the session still runs, so the next sound starts without a chime. */
export function sessionAlive(
  state: PlaybackState | undefined,
  idleSince: number | null,
  now: number,
): boolean {
  if (state === PlaybackState.PLAYING || state === PlaybackState.PAUSED)
    return true;
  return (
    state === PlaybackState.IDLE &&
    idleSince !== null &&
    now - idleSince < IDLE_GRACE_MS
  );
}
