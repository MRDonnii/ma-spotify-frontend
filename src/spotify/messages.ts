import daExtra from "./da-extra.json";
import daOverrides from "./da-overrides.json";

interface MessageTarget {
  mergeLocaleMessage: (
    locale: string,
    message: Record<string, unknown>,
  ) => void;
}

/** Danish strings upstream has not translated yet (da-extra) and the
 *  Spotify wording for a few terms (da-overrides). Kept out of the synced
 *  locale files so upstream translation updates rebase cleanly. */
export function applySpotifyMessages(target: MessageTarget) {
  target.mergeLocaleMessage("da", daExtra);
  target.mergeLocaleMessage("da", daOverrides);
}
