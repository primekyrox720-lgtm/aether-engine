import * as THREE from "three";
import {
  Animator,
  CharacterController,
  configureSunShadow,
  defineComponent,
  disposeObject,
  FollowCamera,
  initPhysics,
  Physics,
  RAPIER,
  type Engine,
  type Entity,
  type GameScene,
  type System,
} from "../engine";

/** Composants spécifiques au jeu. */
const Gem = defineComponent<{ mesh: THREE.Object3D; phase: number; baseY: number }>("gem");

export interface GemRunCallbacks {
  onScore(collected: number, total: number): void;
  onWin(seconds: number): void;
  onProgress?(ratio: number): void;
}

interface Platform {
  pos: [number, number, number];
  size: [number, number, number];
  tint: number;
  tilt?: number;
}

const PLATFORMS: Platform[] = [
  { pos: [0, -0.5, 0], size: [14, 1, 14], tint: 0xffffff },
  { pos: [0, -0.5, -14.5], size: [6, 1, 10], tint: 0xe8e2d8 },
  { pos: [7.5, 0.2, -24], size: [8, 1, 6], tint: 0xd8dde8, tilt: -0.1 },
  { pos: [16, 0.9, -24], size: [6, 1, 6], tint: 0xffffff },
  { pos: [16, 1.8, -15], size: [5, 1, 7], tint: 0xe8e2d8 },
  { pos: [-9, 0.1, -10], size: [5, 1, 5], tint: 0xd8dde8 },
  { pos: [-15, 0.9, -15], size: [5, 1, 5], tint: 0xffffff },
  { pos: [-9, 1.7, -22], size: [6, 1, 6], tint: 0xe8e2d8 },
];

const GEM_POSITIONS: [number, number, number][] = [
  [3, 1, -3], [-4, 1, 3], [0, 1, -17], [0, 1, -11.5], [7.5, 1.7, -24],
  [16, 2.4, -24], [16, 3.3, -13], [-9, 1.6, -10], [-15, 2.4, -15], [-9, 3.2, -22],
];

const SPAWN = new THREE.Vector3(0, 1.2, 4);
const ROBOT_URL = "/models/robot/RobotExpressive.glb";
const SKY_URL = "/hdr/sky_1k.hdr";
const CONCRETE = "/textures/concrete";

/** Répète les UV de chaque face d'une boîte selon sa taille réelle (texture à l'échelle du monde). */
function worldScaleBoxUVs(geo: THREE.BoxGeometry, size: [number, number, number], tile = 3): void {
  const [w, h, d] = size;
  const faces: [number, number][] = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  faces.forEach(([u, v], face) => {
    for (let i = 0; i < 4; i++) {
      const idx = face * 4 + i;
      uv.setXY(idx, (uv.getX(idx) * u) / tile, (uv.getY(idx) * v) / tile);
    }
  });
  uv.needsUpdate = true;
}

/**
 * Démo « Gem Run » : robot animé (marche / course / saut) piloté par un contrôleur
 * de personnage Rapier, décor PBR éclairé par un ciel HDR, ombres et post-traitement photoréaliste.
 */
export class GemRunScene implements GameScene {
  readonly name = "gem-run";
  private engine!: Engine;
  private physics!: Physics;
  private camera = new FollowCamera();
  private sun = new THREE.DirectionalLight(0xfff0d8, 4.2);
  private character!: CharacterController;
  private root = new THREE.Group();
  private visual = new THREE.Group();
  private animator!: Animator;
  private facing = 0;
  private collected = 0;
  private total = GEM_POSITIONS.length;
  private elapsed = 0;
  private finished = false;
  private wasGrounded = true;
  private offs: (() => void)[] = [];
  private move = new THREE.Vector3();
  private tmp = new THREE.Vector3();

  constructor(private readonly callbacks: GemRunCallbacks) {}

  async enter(engine: Engine): Promise<void> {
    this.engine = engine;
    engine.renderer.enablePostFX(true);
    engine.assets.onProgress = (p) => this.callbacks.onProgress?.(p.loaded / Math.max(1, p.total));

    const [, gltf, env, sky, diff, nor, rough] = await Promise.all([
      initPhysics(),
      engine.assets.model(ROBOT_URL),
      engine.assets.environment(SKY_URL, engine.renderer.three),
      engine.assets.hdrTexture(SKY_URL),
      engine.assets.texture(`${CONCRETE}/diff_1k.jpg`),
      engine.assets.texture(`${CONCRETE}/nor_gl_1k.jpg`, false),
      engine.assets.texture(`${CONCRETE}/rough_1k.jpg`, false),
    ]);
    for (const t of [diff, nor, rough]) t.wrapS = t.wrapT = THREE.RepeatWrapping;

    this.physics = new Physics(new THREE.Vector3(0, -9.81, 0));
    this.offs.push(this.physics.bindLifecycle(engine.ecs));
    engine.ecs.addSystem(this.physics.system());
    engine.ecs.addSystem(this.gemSystem());

    this.buildEnvironment(env, sky);
    this.buildLevel({ diff, nor, rough });
    this.spawnCharacter(gltf.scene, gltf.animations);
    this.spawnGems();

    this.camera.distance = 6.5;
    this.camera.height = 3.2;
    this.camera.lookOffset.set(0, 0.5, 0);
    this.camera.target = this.root;
    this.camera.snap();
    engine.setCamera(this.camera.camera);
    const prevResize = engine.renderer.onResize;
    engine.renderer.onResize = (w, h) => this.camera.resize(w, h);
    this.camera.resize(engine.renderer.width, engine.renderer.height);
    this.offs.push(() => (engine.renderer.onResize = prevResize));
    this.offs.push(
      engine.events.on("quality:change", ({ level }) => configureSunShadow(this.sun, level)),
    );
    this.callbacks.onScore(0, this.total);
  }

  private buildEnvironment(env: THREE.Texture, sky: THREE.Texture): void {
    const { scene } = this.engine;
    scene.environment = env;
    scene.environmentIntensity = 0.9;
    scene.background = sky;
    scene.backgroundIntensity = 0.85;
    scene.fog = new THREE.Fog(0xb9cde0, 35, 110);

    // Soleil aligné approximativement avec le ciel HDR ; l'ombre suit le joueur.
    this.sun.position.set(12, 20, 6);
    configureSunShadow(this.sun, this.engine.quality.level);
    scene.add(this.sun, this.sun.target);
  }

  private buildLevel(tex: { diff: THREE.Texture; nor: THREE.Texture; rough: THREE.Texture }): void {
    const { ecs, scene } = this.engine;
    for (const p of PLATFORMS) {
      const geo = new THREE.BoxGeometry(...p.size);
      worldScaleBoxUVs(geo, p.size);
      const mesh = new THREE.Mesh(
        geo,
        new THREE.MeshStandardMaterial({
          color: p.tint,
          map: tex.diff,
          normalMap: tex.nor,
          roughnessMap: tex.rough,
          roughness: 1,
          metalness: 0,
        }),
      );
      mesh.position.set(...p.pos);
      if (p.tilt) mesh.rotation.x = p.tilt;
      mesh.receiveShadow = true;
      mesh.castShadow = true;
      scene.add(mesh);
      this.physics.addBody(
        ecs,
        ecs.create(),
        RAPIER.RigidBodyDesc.fixed(),
        RAPIER.ColliderDesc.cuboid(p.size[0] / 2, p.size[1] / 2, p.size[2] / 2).setFriction(1),
        mesh,
      );
    }

    // Caisses dynamiques que le robot peut pousser.
    const crateMat = new THREE.MeshPhysicalMaterial({
      color: 0xc9733a,
      roughness: 0.45,
      clearcoat: 0.6,
      clearcoatRoughness: 0.3,
    });
    const crateGeo = new THREE.BoxGeometry(0.8, 0.8, 0.8);
    for (let i = 0; i < 6; i++) {
      const mesh = new THREE.Mesh(crateGeo, crateMat);
      mesh.position.set(-3 + (i % 3) * 0.85, 0.4 + Math.floor(i / 3) * 0.82, -4);
      mesh.castShadow = mesh.receiveShadow = true;
      scene.add(mesh);
      this.physics.addBody(
        ecs,
        ecs.create(),
        RAPIER.RigidBodyDesc.dynamic().setLinearDamping(0.4).setAngularDamping(0.4),
        RAPIER.ColliderDesc.cuboid(0.4, 0.4, 0.4).setDensity(0.3),
        mesh,
      );
    }
  }

  private spawnCharacter(model: THREE.Object3D, clips: THREE.AnimationClip[]): void {
    const { ecs, scene } = this.engine;
    const entity: Entity = ecs.create();
    this.character = new CharacterController(this.physics, ecs, entity, SPAWN, this.root);

    // Mise à l'échelle : 1,8 m, pieds au bas de la capsule.
    model.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.frustumCulled = false; // les maillages skinnés ont des bornes peu fiables
      }
    });
    const box = new THREE.Box3().setFromObject(model, true);
    const scale = 1.8 / Math.max(0.001, box.max.y - box.min.y);
    model.scale.multiplyScalar(scale);
    model.position.y = -this.character.footOffset - box.min.y * scale;
    this.visual.add(model);
    this.root.add(this.visual);
    scene.add(this.root);

    this.animator = new Animator(model, clips);
    this.animator.play("Idle", { fade: 0 });
  }

  private spawnGems(): void {
    const { ecs, scene } = this.engine;
    const geo = new THREE.OctahedronGeometry(0.32);
    const mat = new THREE.MeshPhysicalMaterial({
      color: 0x6fe9ff,
      emissive: 0x2bb8e0,
      emissiveIntensity: 2.4, // dépasse le seuil du bloom : halo lumineux
      metalness: 0.1,
      roughness: 0.05,
      iridescence: 1,
      iridescenceIOR: 1.6,
      clearcoat: 1,
    });
    GEM_POSITIONS.forEach((pos, i) => {
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(...pos);
      mesh.castShadow = true;
      const glow = new THREE.PointLight(0x5ee7ff, 1.2, 2.5, 2);
      mesh.add(glow);
      scene.add(mesh);
      const e = ecs.create();
      ecs.add(e, Gem, { mesh, phase: i * 0.7, baseY: pos[1] });
    });
  }

  private gemSystem(): System {
    return {
      name: "gems",
      update: (world, dt) => {
        const t = this.engine.time.elapsed;
        for (const e of world.query(Gem)) {
          const gem = world.get(e, Gem)!;
          gem.mesh.rotation.y += 1.8 * dt;
          gem.mesh.position.y = gem.baseY + Math.sin(t * 2.5 + gem.phase) * 0.12;
        }
      },
    };
  }

  fixedUpdate(dt: number): void {
    if (this.finished) return;
    const { input } = this.engine;
    // Direction relative à la caméra.
    this.camera.forward(this.move).multiplyScalar(input.move.y);
    this.move.addScaledVector(this.camera.right(this.tmp), input.move.x);
    this.character.step(this.move, dt);
    if (this.character.jumped) this.engine.audio.beep(440, 0.07, "triangle", 0.18);

    const p = this.character.body.translation();
    this.collectGems(p);
    if (p.y < -15) this.respawn();
    this.elapsed += dt;
  }

  private collectGems(pos: { x: number; y: number; z: number }): void {
    const { ecs, audio, input } = this.engine;
    for (const e of ecs.query(Gem)) {
      const gem = ecs.get(e, Gem)!;
      const g = gem.mesh.position;
      if ((g.x - pos.x) ** 2 + (g.y - pos.y) ** 2 + (g.z - pos.z) ** 2 > 1.3) continue;
      this.engine.scene.remove(gem.mesh);
      ecs.destroy(e);
      this.collected += 1;
      audio.beep(880 + this.collected * 40, 0.12, "sine", 0.25);
      input.haptic(20);
      this.callbacks.onScore(this.collected, this.total);
      if (this.collected === this.total) {
        this.finished = true;
        this.animator.play("Dance", { fade: 0.3 });
        audio.beep(1320, 0.4, "square", 0.15);
        this.callbacks.onWin(this.elapsed);
      }
    }
  }

  private respawn(): void {
    this.character.teleport(SPAWN);
    this.engine.audio.beep(180, 0.25, "sawtooth", 0.15);
    this.engine.input.haptic(60);
  }

  private updateAnimation(dt: number): void {
    const c = this.character;
    const speed = c.speed;
    if (!this.finished) {
      if (!c.grounded && (c.velocity.y > 2 || !this.wasGrounded)) {
        this.animator.play("Jump", { fade: 0.12, loop: false });
      } else if (c.grounded) {
        if (speed < 0.3) this.animator.play("Idle", { fade: 0.25 });
        else if (speed < 3.8) this.animator.play("Walking", { fade: 0.2, timeScale: speed / 2.2 });
        else this.animator.play("Running", { fade: 0.2, timeScale: speed / 6 });
      }
      if (speed > 0.3) {
        const target = Math.atan2(c.velocity.x, c.velocity.z);
        let diff = target - this.facing;
        diff = Math.atan2(Math.sin(diff), Math.cos(diff));
        this.facing += diff * (1 - Math.exp(-12 * dt));
        this.visual.rotation.y = this.facing;
      }
    }
    this.wasGrounded = c.grounded;
    this.animator.update(dt);
  }

  update(dt: number, alpha: number): void {
    if (this.engine.input.pressed("jump")) this.character.requestJump();
    this.physics.sync(this.engine.ecs, alpha);
    this.updateAnimation(dt);
    this.camera.update(dt);
    const p = this.root.position;
    this.sun.position.set(p.x + 12, p.y + 20, p.z + 6);
    this.sun.target.position.copy(p);
  }

  get time(): number {
    return this.elapsed;
  }

  get state() {
    if (!this.character) return null;
    const p = this.character.body.translation();
    return {
      collected: this.collected,
      total: this.total,
      elapsed: this.elapsed,
      grounded: this.character.grounded,
      animation: this.animator.currentName,
      speed: this.character.speed,
      player: { x: p.x, y: p.y, z: p.z },
      finished: this.finished,
    };
  }

  exit(): void {
    this.offs.forEach((off) => off());
    this.offs = [];
    this.animator.dispose();
    this.character.dispose();
    disposeObject(this.engine.scene);
    this.engine.scene.environment?.dispose();
    (this.engine.scene.background as THREE.Texture | null)?.dispose?.();
    this.engine.assets.clear();
    this.engine.ecs.removeSystem("physics");
    this.engine.ecs.removeSystem("gems");
    this.engine.ecs.clear();
    this.physics.dispose();
  }
}
