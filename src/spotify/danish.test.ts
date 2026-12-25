import { i18n, switchLocale } from "@/plugins/i18n";
import { describe, expect, it } from "vitest";

describe("Danish translations with lazy locale loading", () => {
  it("loads upstream Danish and layers Spotify's Danish additions on top", async () => {
    await switchLocale("da");
    try {
      expect(i18n.global.t("add_library")).toBe("Føj til bibliotek");
      expect(i18n.global.t("actions")).toBe("Handlinger");
      expect(i18n.global.t("library_empty.title")).toBe("Her er intet endnu");
      expect(i18n.global.t("spotify.your_library")).toBe("Dit bibliotek");
      expect(i18n.global.t("move_or_join.move_here")).toBe("Flyt hertil");
    } finally {
      await switchLocale("en");
    }
  });
});
