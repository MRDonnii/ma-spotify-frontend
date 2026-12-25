import daExtra from "./da-extra.json";
import daOverrides from "./da-overrides.json";

interface MessageTarget {
  mergeLocaleMessage: (
    locale: string,
    message: Record<string, unknown>,
  ) => void;
  setLocaleMessage?: (locale: string, message: never) => void;
}

/** Danish strings upstream has not translated yet (da-extra) and the
 *  Spotify wording for a few terms (da-overrides). Kept out of the synced
 *  locale files so upstream translation updates rebase cleanly. */
/** Upstream loads a language only when it is missing, so ours must not be there first:
 *  Danish is added when upstream's Danish arrives, the rest right away. */
export function applySpotifyMessages(target: MessageTarget) {
  const later: Record<string, unknown>[] = [];
  const set = target.setLocaleMessage?.bind(target);
  addapplySpotifyMessages({
    mergeLocaleMessage: (locale, message) => {
      if (set && locale === "da") later.push(message);
      else target.mergeLocaleMessage(locale, message);
    },
  });
  if (!set) return;
  target.setLocaleMessage = (locale, message) => {
    set(locale, message);
    if (locale === "da")
      later.forEach((ours) => target.mergeLocaleMessage("da", ours));
  };
}

function addapplySpotifyMessages(target: MessageTarget) {
  target.mergeLocaleMessage("da", daExtra);
  target.mergeLocaleMessage("da", daOverrides);
}
