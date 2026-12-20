// The note before the next measurement also says whether the speaker was moved at all.
// Claude AI, 2026-12-20.
import { $t } from "@/plugins/i18n";
import { mount } from "@vue/test-utils";
import { expect, it } from "vitest";
import { reactive } from "vue";
import NextTry from "./NextTry.vue";
import type { MovesFlow } from "./useMoves";

it("keeps the place when words are added to 'not moved', and drops it for other words", async () => {
  const moves = reactive({
    note: "",
    at: null as string | null,
    standing: { id: "a", place: "a" },
    comparison: { best: { id: "a", n: 1, place: "a" } },
    suggestion: null,
  });
  const wrapper = mount(NextTry, {
    props: { moves: moves as unknown as MovesFlow },
  });
  const same = $t("equalizer.moves.chip_same");
  await wrapper
    .findAll("button")
    .find((b) => b.text() === same)!
    .trigger("click");
  expect(moves).toMatchObject({ note: same, at: "a" });
  await wrapper.find("input").setValue(`${same}, door open`);
  expect(moves).toMatchObject({ note: `${same}, door open`, at: "a" });
  await wrapper.find("input").setValue("20 cm");
  expect(moves).toMatchObject({ note: "20 cm", at: null });
});
