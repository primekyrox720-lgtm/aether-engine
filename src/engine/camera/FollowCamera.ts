import * as THREE from "three";

/**
 * Caméra de suivi à la troisième personne, amortie et indépendante du framerate
 * (lissage exponentiel). L'angle `yaw` peut être tourné par le joueur.
 */
export class FollowCamera {
  readonly camera: THREE.PerspectiveCamera;
  target?: THREE.Object3D;
  distance = 9;
  height = 5;
  yaw = 0;
  /** Plus c'est grand, plus la caméra rattrape vite la cible. */
  stiffness = 6;
  lookOffset = new THREE.Vector3(0, 0.8, 0);
  private desired = new THREE.Vector3();
  private look = new THREE.Vector3();

  constructor(fov = 55) {
    this.camera = new THREE.PerspectiveCamera(fov, 1, 0.1, 400);
  }

  resize(width: number, height: number): void {
    this.camera.aspect = width / height;
    // En portrait, on élargit le champ pour garder le décor visible.
    this.camera.fov = width < height ? 70 : 55;
    this.camera.updateProjectionMatrix();
  }

  /** Avance de la caméra (axe du sol) : utile pour orienter les déplacements par rapport à la vue. */
  forward(out = new THREE.Vector3()): THREE.Vector3 {
    return out.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
  }

  right(out = new THREE.Vector3()): THREE.Vector3 {
    return out.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
  }

  snap(): void {
    this.update(1, true);
  }

  update(dt: number, instant = false): void {
    if (!this.target) return;
    const p = this.target.position;
    this.desired.set(
      p.x + Math.sin(this.yaw) * this.distance,
      p.y + this.height,
      p.z + Math.cos(this.yaw) * this.distance,
    );
    const k = instant ? 1 : 1 - Math.exp(-this.stiffness * dt);
    this.camera.position.lerp(this.desired, k);
    this.look.copy(p).add(this.lookOffset);
    this.camera.lookAt(this.look);
  }
}
