import { describe, expect, it } from "vitest";
import { createVolumeStepper } from "./volumeStepper";

describe("createVolumeStepper", () => {
  it("counts quick taps although the player still reports the old volume", () => {
    const sent: number[] = [];
    const step = createVolumeStepper(
      () => 37,
      (v) => sent.push(v),
      () => 0,
    );
    step(1);
    step(1);
    step(-1);
    expect(sent).toEqual([38, 39, 38]);
  });

  it("starts from the player again after a pause", () => {
    const sent: number[] = [];
    let time = 0;
    let volume = 37;
    const step = createVolumeStepper(
      () => volume,
      (v) => sent.push(v),
      () => time,
    );
    step(1);
    time = 5000;
    volume = 20;
    step(1);
    expect(sent).toEqual([38, 21]);
  });

  it("stays within 0 and 100", () => {
    const sent: number[] = [];
    createVolumeStepper(
      () => 100,
      (v) => sent.push(v),
    )(1);
    createVolumeStepper(
      () => 0,
      (v) => sent.push(v),
    )(-1);
    expect(sent).toEqual([]);
  });
});
