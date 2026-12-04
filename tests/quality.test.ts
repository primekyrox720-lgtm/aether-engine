import { describe, expect, it } from "vitest";
import { AdaptiveQuality, adaptQuality, detectInitialQuality } from "../src/engine/render/quality";

describe("qualité adaptative", () => {
  it("démarre en mobile sur écran tactile", () => {
    expect(detectInitialQuality({ width: 1200, coarsePointer: true, hardwareConcurrency: 8 })).toBe("mobile");
    expect(detectInitialQuality({ width: 1400, coarsePointer: false, hardwareConcurrency: 8, deviceMemory: 8 })).toBe("ultra");
  });

  it("ne change que d'un palier et respecte le mode manuel", () => {
    expect(adaptQuality("ultra", 20, true)).toBe("balanced");
    expect(adaptQuality("mobile", 60, true)).toBe("balanced");
    expect(adaptQuality("ultra", 20, false)).toBe("ultra");
  });

  it("mesure sur une fenêtre puis attend un délai", () => {
    const q = new AdaptiveQuality("ultra", 1, 3);
    let change = null;
    for (let i = 0; i < 25; i++) change = q.sample(1 / 20) ?? change;
    expect(change).toBe("balanced");
    let again = null;
    for (let i = 0; i < 25; i++) again = q.sample(1 / 20) ?? again;
    expect(again).toBeNull();
  });
});
