import { describe, expect, it } from "vitest";
import {
  CATALOGUE,
  generalFor,
  matchModel,
  searchSpeakers,
  SPEAKER_TYPES,
  speakerById,
} from "./catalogue";
import { catalogueProblems } from "./validateCatalogue";

describe("the speaker catalogue", () => {
  it("has nothing wrong in it", () => {
    expect(catalogueProblems(CATALOGUE)).toEqual([]);
  });

  it("finds what is wrong in a new entry", () => {
    const entry = structuredClone(speakerById("martinlogan-vista")!);
    entry.placement.rearWallCm = { min: 80, ideal: 70, max: null };
    entry.steps[0].da = "";
    const problems = catalogueProblems([...CATALOGUE, entry]);
    expect(problems).toContain("martinlogan-vista: id used twice");
    expect(problems).toContain("martinlogan-vista: steps[0] needs en and da");
    expect(problems.some((p) => p.includes("min <= ideal <= max"))).toBe(true);
    expect(catalogueProblems({})).toHaveLength(1);
  });

  it("has general advice for every type", () => {
    for (const type of SPEAKER_TYPES) expect(generalFor(type)).toBeDefined();
  });

  it("knows a speaker by the model its player reports, and only by the whole name", () => {
    const id = (model?: string, maker?: string) =>
      matchModel(model, maker)?.id ?? null;
    expect(id("Google Home Mini")).toBe("google-home-mini-1");
    expect(id("Google Home")).toBe("google-home-2016");
    expect(id("Nest Mini", "Google")).toBe("google-nest-mini-2");
    expect(id("HomePod Mini", "Apple")).toBe("apple-homepod-mini");
    expect(id("Play:5", "Sonos")).toBe("sonos-play5-gen1");
    expect(id("Some Streamer 3")).toBeNull();
    expect(id("")).toBeNull();
    expect(id()).toBeNull();
  });

  it("is searched by brand, model and type", () => {
    const ids = (q: string) =>
      searchSpeakers(q, (t) => (t === "dipole" ? "Panel" : t)).map((e) => e.id);
    expect(ids("vista")).toEqual(["martinlogan-vista"]);
    expect(ids("panel")).toEqual(["martinlogan-vista"]);
    expect(ids("google mini")).toHaveLength(2);
    expect(ids("play 5")).toEqual(["sonos-play5-gen1"]);
    expect(ids("")).toHaveLength(CATALOGUE.filter((e) => !e.general).length);
    expect(ids("nothing like it")).toEqual([]);
  });
});
