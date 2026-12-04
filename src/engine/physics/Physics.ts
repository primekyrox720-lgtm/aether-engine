import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import { defineComponent, type Entity, type System, type World } from "../ecs/World";

export { RAPIER };

/** Lie une entité à un corps Rapier et (optionnellement) à un Object3D affiché. */
export interface RigidBodyComponent {
  body: RAPIER.RigidBody;
  object?: THREE.Object3D;
  /** Pose précédente, pour interpoler le rendu entre deux pas physiques. */
  prevPosition: THREE.Vector3;
  prevRotation: THREE.Quaternion;
}

export const RigidBody = defineComponent<RigidBodyComponent>("rigidBody");

export interface CollisionEvent {
  a: Entity | undefined;
  b: Entity | undefined;
  started: boolean;
}

let initPromise: Promise<void> | null = null;
/** Charge le module WASM de Rapier une seule fois. */
export function initPhysics(): Promise<void> {
  initPromise ??= RAPIER.init();
  return initPromise;
}

/**
 * Monde physique Rapier (WASM) : pas fixe, événements de collision, raycast,
 * interpolation de rendu. Appeler `await initPhysics()` avant de créer une instance.
 */
export class Physics {
  readonly world: RAPIER.World;
  private readonly events: RAPIER.EventQueue;
  private colliderToEntity = new Map<number, Entity>();
  private _tmpV = new THREE.Vector3();
  private _tmpQ = new THREE.Quaternion();
  onCollision?: (event: CollisionEvent) => void;

  constructor(gravity = new THREE.Vector3(0, -9.81, 0)) {
    this.world = new RAPIER.World({ x: gravity.x, y: gravity.y, z: gravity.z });
    this.events = new RAPIER.EventQueue(true);
  }

  /** Crée un corps + collider, l'attache à l'entité et enregistre le lien collider→entité. */
  addBody(
    ecs: World,
    entity: Entity,
    bodyDesc: RAPIER.RigidBodyDesc,
    colliderDesc: RAPIER.ColliderDesc | RAPIER.ColliderDesc[],
    object?: THREE.Object3D,
  ): RigidBodyComponent {
    if (object) {
      bodyDesc.setTranslation(object.position.x, object.position.y, object.position.z);
      const q = object.quaternion;
      bodyDesc.setRotation({ x: q.x, y: q.y, z: q.z, w: q.w });
    }
    const body = this.world.createRigidBody(bodyDesc);
    for (const desc of Array.isArray(colliderDesc) ? colliderDesc : [colliderDesc]) {
      desc.setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS);
      const collider = this.world.createCollider(desc, body);
      this.colliderToEntity.set(collider.handle, entity);
    }
    const t = body.translation();
    const r = body.rotation();
    return ecs.add(entity, RigidBody, {
      body,
      object,
      prevPosition: new THREE.Vector3(t.x, t.y, t.z),
      prevRotation: new THREE.Quaternion(r.x, r.y, r.z, r.w),
    });
  }

  removeBody(component: RigidBodyComponent): void {
    for (let i = 0; i < component.body.numColliders(); i++) {
      this.colliderToEntity.delete(component.body.collider(i).handle);
    }
    this.world.removeRigidBody(component.body);
  }

  entityOf(colliderHandle: number): Entity | undefined {
    return this.colliderToEntity.get(colliderHandle);
  }

  step(ecs: World, dt: number): void {
    for (const e of ecs.query(RigidBody)) {
      const rb = ecs.get(e, RigidBody)!;
      const t = rb.body.translation();
      const r = rb.body.rotation();
      rb.prevPosition.set(t.x, t.y, t.z);
      rb.prevRotation.set(r.x, r.y, r.z, r.w);
    }
    this.world.timestep = dt;
    this.world.step(this.events);
    this.events.drainCollisionEvents((h1, h2, started) => {
      this.onCollision?.({ a: this.entityOf(h1), b: this.entityOf(h2), started });
    });
  }

  /** Copie la pose physique (interpolée par `alpha`) dans les Object3D. */
  sync(ecs: World, alpha: number): void {
    for (const e of ecs.query(RigidBody)) {
      const rb = ecs.get(e, RigidBody)!;
      if (!rb.object) continue;
      const t = rb.body.translation();
      const r = rb.body.rotation();
      this._tmpV.set(t.x, t.y, t.z);
      this._tmpQ.set(r.x, r.y, r.z, r.w);
      rb.object.position.lerpVectors(rb.prevPosition, this._tmpV, alpha);
      rb.object.quaternion.slerpQuaternions(rb.prevRotation, this._tmpQ, alpha);
    }
  }

  /** Lancer de rayon ; renvoie la distance et l'entité touchée. */
  raycast(
    origin: THREE.Vector3,
    direction: THREE.Vector3,
    maxDistance: number,
    exclude?: RAPIER.RigidBody,
  ): { distance: number; entity: Entity | undefined } | null {
    const ray = new RAPIER.Ray(origin, direction);
    const hit = this.world.castRay(ray, maxDistance, true, undefined, undefined, undefined, exclude);
    if (!hit) return null;
    return { distance: hit.timeOfImpact, entity: this.entityOf(hit.collider.handle) };
  }

  /** Système ECS prêt à l'emploi : pas physique à pas fixe. */
  system(): System {
    return {
      name: "physics",
      fixedUpdate: (ecs, dt) => this.step(ecs, dt),
    };
  }

  /** Branche la suppression automatique des corps quand une entité est détruite. */
  bindLifecycle(ecs: World): () => void {
    return ecs.onDestroy((entity) => {
      const rb = ecs.get(entity, RigidBody);
      if (rb) this.removeBody(rb);
    });
  }

  dispose(): void {
    this.events.free();
    this.world.free();
  }
}
