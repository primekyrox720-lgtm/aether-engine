import { describe, expect, it, vi } from "vitest";
import { defineComponent, World } from "../src/engine/ecs/World";

const Pos = defineComponent<{ x: number }>("pos");
const Vel = defineComponent<{ v: number }>("vel");

describe("World (ECS)", () => {
  it("interroge les entités possédant tous les composants", () => {
    const w = new World();
    const a = w.create();
    const b = w.create();
    w.add(a, Pos, { x: 0 });
    w.add(a, Vel, { v: 1 });
    w.add(b, Pos, { x: 5 });
    expect([...w.query(Pos, Vel)]).toEqual([a]);
    expect([...w.query(Pos)].sort()).toEqual([a, b]);
  });

  it("exécute les systèmes et diffère les destructions", () => {
    const w = new World();
    const e = w.create();
    w.add(e, Pos, { x: 0 });
    w.add(e, Vel, { v: 2 });
    w.addSystem({
      name: "move",
      fixedUpdate: (world, dt) => {
        for (const id of world.query(Pos, Vel)) {
          world.get(id, Pos)!.x += world.get(id, Vel)!.v * dt;
          if (world.get(id, Pos)!.x >= 2) world.destroy(id);
        }
      },
    });
    w.fixedUpdate(0.5);
    expect(w.get(e, Pos)!.x).toBe(1);
    w.fixedUpdate(0.5);
    expect(w.isAlive(e)).toBe(false);
    expect(w.get(e, Pos)).toBeUndefined();
  });

  it("appelle les hooks de destruction", () => {
    const w = new World();
    const hook = vi.fn();
    w.onDestroy(hook);
    const e = w.create();
    w.destroy(e);
    w.flush();
    expect(hook).toHaveBeenCalledWith(e);
    expect(w.count).toBe(0);
  });
});
