import * as THREE from "three";
import type { Entity, World } from "../ecs/World";
import { RAPIER, type Physics, type RigidBodyComponent } from "./Physics";

export interface CharacterOptions {
  radius?: number;
  halfHeight?: number;
  gravity?: number;
  jumpSpeed?: number;
  walkSpeed?: number;
  runSpeed?: number;
  /** Accélération au sol (m/s²) ; réduite en l'air. */
  acceleration?: number;
  airControl?: number;
}

/**
 * Contrôleur de personnage cinématique (capsule Rapier + KinematicCharacterController) :
 * pentes, marches automatiques, collage au sol, poussée des objets dynamiques,
 * saut avec coyote time et tampon — réglages pensés pour le tactile.
 */
export class CharacterController {
  readonly body: RAPIER.RigidBody;
  readonly collider: RAPIER.Collider;
  readonly component: RigidBodyComponent;
  readonly velocity = new THREE.Vector3();
  grounded = false;
  /** Vient de quitter le sol par un saut (pour déclencher l'animation). */
  jumped = false;
  private controller: RAPIER.KinematicCharacterController;
  private coyote = 0;
  private jumpBuffer = 0;
  private readonly o: Required<CharacterOptions>;
  private desired = new THREE.Vector3();

  constructor(
    private readonly physics: Physics,
    ecs: World,
    entity: Entity,
    position: THREE.Vector3,
    object?: THREE.Object3D,
    options: CharacterOptions = {},
  ) {
    this.o = {
      radius: 0.35,
      halfHeight: 0.55,
      gravity: -24,
      jumpSpeed: 9,
      walkSpeed: 2.2,
      runSpeed: 6.5,
      acceleration: 40,
      airControl: 0.4,
      ...options,
    };
    const holder = object ?? new THREE.Object3D();
    holder.position.copy(position);
    this.component = physics.addBody(
      ecs,
      entity,
      RAPIER.RigidBodyDesc.kinematicPositionBased(),
      RAPIER.ColliderDesc.capsule(this.o.halfHeight, this.o.radius).setFriction(0),
      holder,
    );
    if (!object) this.component.object = undefined;
    this.body = this.component.body;
    this.collider = this.body.collider(0);
    this.controller = physics.world.createCharacterController(0.02);
    this.controller.setUp({ x: 0, y: 1, z: 0 });
    this.controller.setMaxSlopeClimbAngle((50 * Math.PI) / 180);
    this.controller.setMinSlopeSlideAngle((35 * Math.PI) / 180);
    this.controller.enableAutostep(0.35, 0.2, false);
    this.controller.enableSnapToGround(0.3);
    this.controller.setApplyImpulsesToDynamicBodies(true);
    this.controller.setCharacterMass(70);
  }

  /** Hauteur du centre de la capsule au-dessus des pieds. */
  get footOffset(): number {
    return this.o.halfHeight + this.o.radius;
  }

  get maxSpeed(): number {
    return this.o.runSpeed;
  }

  /** Demande un saut ; il sera exécuté dès que possible pendant ~150 ms. */
  requestJump(): void {
    this.jumpBuffer = 0.15;
  }

  /**
   * @param move direction souhaitée dans le plan XZ, longueur 0..1 (1 = course).
   */
  step(move: THREE.Vector3, dt: number): void {
    const o = this.o;
    const targetSpeed = THREE.MathUtils.lerp(0, o.runSpeed, Math.min(move.length(), 1));
    const tx = move.lengthSq() > 0 ? (move.x / move.length()) * targetSpeed : 0;
    const tz = move.lengthSq() > 0 ? (move.z / move.length()) * targetSpeed : 0;
    const accel = o.acceleration * (this.grounded ? 1 : o.airControl) * dt;
    this.velocity.x += THREE.MathUtils.clamp(tx - this.velocity.x, -accel, accel);
    this.velocity.z += THREE.MathUtils.clamp(tz - this.velocity.z, -accel, accel);

    this.coyote = this.grounded ? 0.12 : Math.max(0, this.coyote - dt);
    this.jumpBuffer = Math.max(0, this.jumpBuffer - dt);
    this.jumped = false;
    if (this.jumpBuffer > 0 && this.coyote > 0) {
      this.velocity.y = o.jumpSpeed;
      this.jumpBuffer = 0;
      this.coyote = 0;
      this.jumped = true;
    } else if (this.grounded && this.velocity.y < 0) {
      this.velocity.y = -1; // garde le contact avec le sol
    } else {
      this.velocity.y = Math.max(this.velocity.y + o.gravity * dt, -40);
    }

    this.desired.copy(this.velocity).multiplyScalar(dt);
    this.controller.computeColliderMovement(this.collider, this.desired);
    const m = this.controller.computedMovement();
    this.grounded = this.controller.computedGrounded();
    // Plafond : on annule la vitesse verticale si on se cogne.
    if (this.velocity.y > 0 && m.y < this.desired.y * 0.5) this.velocity.y = 0;
    const p = this.body.translation();
    this.body.setNextKinematicTranslation({ x: p.x + m.x, y: p.y + m.y, z: p.z + m.z });
  }

  /** Vitesse horizontale actuelle (m/s). */
  get speed(): number {
    return Math.hypot(this.velocity.x, this.velocity.z);
  }

  teleport(position: THREE.Vector3): void {
    this.body.setTranslation(position, true);
    this.body.setNextKinematicTranslation(position);
    this.component.prevPosition.copy(position);
    this.velocity.set(0, 0, 0);
  }

  dispose(): void {
    this.physics.world.removeCharacterController(this.controller);
  }
}
