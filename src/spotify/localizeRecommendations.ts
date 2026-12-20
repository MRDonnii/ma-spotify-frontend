import type { RecommendationFolder } from "@/plugins/api/interfaces";
import { $t, i18n } from "@/plugins/i18n";
import { localizeRecommendationFolder } from "./recommendationTitles";

const translate = (key: string) =>
  i18n.global.te(key) ? String($t(key)) : undefined;

/** The Home rows with the server's untranslated built-in names localized. */
export function localizeRecommendations(
  folders: RecommendationFolder[],
): RecommendationFolder[] {
  return folders.map((folder) =>
    localizeRecommendationFolder(folder, translate),
  );
}
