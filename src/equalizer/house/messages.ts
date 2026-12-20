// The house part's texts: its own i18n/ and that of every feature folder, found by itself, so
// each feature brings its own. Claude AI, 2026-12-20.
interface MessageTarget {
  mergeLocaleMessage: (
    locale: string,
    message: Record<string, unknown>,
  ) => void;
}

const found = import.meta.glob<Record<string, unknown>>(
  ["./i18n/*.json", "./*/i18n/*.json"],
  { eager: true, import: "default" },
);

export function applyHouseMessages(target: MessageTarget) {
  for (const path of Object.keys(found).sort()) {
    const locale = path.match(/\/(\w+)\.json$/)?.[1];
    if (locale === "en" || locale === "da")
      target.mergeLocaleMessage(locale, found[path]);
  }
}
