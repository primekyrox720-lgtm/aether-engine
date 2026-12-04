import { describe, expect, it } from "vitest";
import { FixedStepLoop } from "../src/engine/core/FixedStepLoop";

describe("FixedStepLoop", () => {
  it("exécute des pas fixes indépendamment du framerate", () => {
    const loop = new FixedStepLoop(1 / 60);
    let steps = 0;
    for (let i = 0; i < 30; i++) loop.advance(1 / 30, () => steps++);
    expect(steps).toBe(60);
  });

  it("limite les pas pour éviter la spirale de la mort", () => {
    const loop = new FixedStepLoop(1 / 60, 5);
    expect(loop.advance(0.1, () => undefined)).toBe(5);
    expect(loop.alpha).toBe(0);
  });

  it("ignore les deltas invalides", () => {
    const loop = new FixedStepLoop();
    expect(loop.advance(Number.NaN, () => undefined)).toBe(0);
    expect(loop.advance(-1, () => undefined)).toBe(0);
  });

  it("expose une fraction d'interpolation", () => {
    const loop = new FixedStepLoop(0.1);
    loop.advance(0.05, () => undefined);
    expect(loop.alpha).toBeCloseTo(0.5);
  });
});
