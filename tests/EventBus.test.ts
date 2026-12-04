import { describe, expect, it, vi } from "vitest";
import { EventBus } from "../src/engine/core/EventBus";

describe("EventBus", () => {
  it("émet, désabonne et gère once", () => {
    const bus = new EventBus<{ hit: number }>();
    const a = vi.fn();
    const b = vi.fn();
    const off = bus.on("hit", a);
    bus.once("hit", b);
    bus.emit("hit", 1);
    off();
    bus.emit("hit", 2);
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledTimes(1);
  });
});
