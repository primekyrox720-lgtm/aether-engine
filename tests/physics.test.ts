import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { World } from "../src/engine/ecs/World";
import { initPhysics, Physics, RAPIER, RigidBody } from "../src/engine/physics/Physics";

describe("Physics (Rapier)", () => {
  it("fait tomber une bille sur le sol et la synchronise", async () => {
    await initPhysics();
    const ecs = new World();
    const physics = new Physics();
    physics.bindLifecycle(ecs);
    ecs.addSystem(physics.system());
    physics.addBody(ecs, ecs.create(), RAPIER.RigidBodyDesc.fixed(), RAPIER.ColliderDesc.cuboid(10, 0.5, 10));
    const mesh = new THREE.Object3D();
    mesh.position.set(0, 5, 0);
    const ball = ecs.create();
    physics.addBody(ecs, ball, RAPIER.RigidBodyDesc.dynamic(), RAPIER.ColliderDesc.ball(0.5), mesh);
    for (let i = 0; i < 240; i++) ecs.fixedUpdate(1 / 60);
    physics.sync(ecs, 1);
    expect(mesh.position.y).toBeGreaterThan(0.9);
    expect(mesh.position.y).toBeLessThan(1.1);
    const hit = physics.raycast(new THREE.Vector3(0, 5, 0), new THREE.Vector3(0, -1, 0), 10);
    expect(hit?.entity).toBe(ball);
    ecs.destroy(ball);
    ecs.flush();
    expect(ecs.get(ball, RigidBody)).toBeUndefined();
    expect(physics.world.bodies.len()).toBe(1);
    physics.dispose();
  });
});
