import { describe, expect, it } from "vitest";
import { applyDeadzone, combineAxes } from "../src/engine/input/axis";

describe("axes d'entrée", () => {
  it("applique une zone morte radiale continue", () => {
    expect(applyDeadzone({ x: 0.1, y: 0 })).toEqual({ x: 0, y: 0 });
    expect(applyDeadzone({ x: 1, y: 0 }).x).toBeCloseTo(1);
    expect(applyDeadzone({ x: 0.575, y: 0 }).x).toBeCloseTo(0.5);
  });

  it("normalise les diagonales", () => {
    const v = combineAxes({ x: 1, y: 0 }, { x: 0, y: 1 });
    expect(Math.hypot(v.x, v.y)).toBeCloseTo(1);
  });
});
