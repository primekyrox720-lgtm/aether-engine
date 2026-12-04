import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import {
  configureSunShadow,
  defineComponent,
  disposeObject,
  FollowCamera,
  initPhysics,
  Physics,
  RAPIER,
  RigidBody,
  type Engine,
  type Entity,
  type GameScene,
  type System,
} from "../engine";

/** Composants spécifiques au jeu. */
const Gem = defineComponent<{ mesh: THREE.Object3D; phase: number }>("gem");
const Spin = defineComponent<{ speed: number }>("spin");

export interface GemRunCallbacks {
  onScore(collected: number, total: number): void;
  onWin(seconds: number): void;
}

interface Platform {
  pos: [number, number, number];
  size: [number, number, number];
  color: number;
  tilt?: number;
}

const PLATFORMS: Platform[] = [
  { pos: [0, -0.5, 0], size: [14, 1, 14], color: 0x3a4152 },
  { pos: [0, -0.5, -16], size: [6, 1, 10], color: 0x485166 },
  { pos: [9, 0.6, -24], size: [8, 1, 6], color: 0x56607a, tilt: -0.12 },
  { pos: [18, 1.5, -24], size: [6, 1, 6], color: 0x3a4152 },
  { pos: [18, 2.5, -14], size: [5, 1, 8], color: 0x485166 },
  { pos: [-10, 0.2, -10], size: [5, 1, 5], color: 0x56607a },
  { pos: [-16, 1.2, -16], size: [5, 1, 5], color: 0x3a4152 },
  { pos: [-10, 2.2, -24], size: [6, 1, 6], color: 0x485166 },
];

const GEM_POSITIONS: [number, number, number][] = [
  [3, 1, -3], [-4, 1, 3], [0, 1, -18], [0, 1, -12], [9, 2.4, -24],
  [18, 3, -24], [18, 4, -12], [-10, 1.8, -10], [-16, 2.8, -16], [-10, 3.8, -24],
];

const SPAWN = new THREE.Vector3(0, 2, 4);

/**
 * Scène de démonstration : bille physique contrôlable (joystick/clavier/manette),
 * plateformes, sauts, gemmes à ramasser, chrono et réapparition après une chute.
 */
export class GemRunScene implements GameScene {
  readonly name = "gem-run";
  private engine!: Engine;
  private physics!: Physics;
  private camera = new FollowCamera();
  private sun = new THREE.DirectionalLight(0xfff1dc, 3);
  private player!: { entity: Entity; mesh: THREE.Mesh; body: RAPIER.RigidBody };
  private collected = 0;
  private total = GEM_POSITIONS.length;
  private elapsed = 0;
  private finished = false;
  private grounded = false;
  private jumpBuffer = 0;
  private coyote = 0;
  private offs: (() => void)[] = [];
  private tmp = new THREE.Vector3();
  private tmp2 = new THREE.Vector3();
  private down = new THREE.Vector3(0, -1, 0);

  constructor(private readonly callbacks: GemRunCallbacks) {}

  async enter(engine: Engine): Promise<void> {
    this.engine = engine;
    await initPhysics();
    this.physics = new Physics();
    this.offs.push(this.physics.bindLifecycle(engine.ecs));
    engine.ecs.addSystem(this.physics.system());
    engine.ecs.addSystem(this.spinSystem());

    this.buildEnvironment();
    this.buildLevel();
    this.spawnPlayer();
    this.spawnGems();

    this.camera.target = this.player.mesh;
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

  private buildEnvironment(): void {
    const { scene, renderer } = this.engine;
    const sky = new THREE.Color(0x8fb7e0);
    scene.background = sky;
    scene.fog = new THREE.Fog(sky, 30, 90);
    const pmrem = new THREE.PMREMGenerator(renderer.three);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environmentIntensity = 0.5;
    pmrem.dispose();

    scene.add(new THREE.HemisphereLight(0xcfe6ff, 0x2a2420, 0.8));
    this.sun.position.set(10, 18, 8);
    configureSunShadow(this.sun, this.engine.quality.level);
    scene.add(this.sun, this.sun.target);
  }

  private buildLevel(): void {
    const { ecs, scene } = this.engine;
    for (const p of PLATFORMS) {
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(...p.size),
        new THREE.MeshStandardMaterial({ color: p.color, roughness: 0.85, metalness: 0.05 }),
      );
      mesh.position.set(...p.pos);
      if (p.tilt) mesh.rotation.x = p.tilt;
      mesh.receiveShadow = true;
      mesh.castShadow = true;
      scene.add(mesh);
      const e = ecs.create();
      this.physics.addBody(
        ecs,
        e,
        RAPIER.RigidBodyDesc.fixed(),
        RAPIER.ColliderDesc.cuboid(p.size[0] / 2, p.size[1] / 2, p.size[2] / 2).setFriction(1),
        mesh,
      );
    }

    // Quelques caisses dynamiques pour montrer les interactions physiques.
    const crateMat = new THREE.MeshStandardMaterial({ color: 0xb07a45, roughness: 0.7 });
    const crateGeo = new THREE.BoxGeometry(1, 1, 1);
    for (let i = 0; i < 6; i++) {
      const mesh = new THREE.Mesh(crateGeo, crateMat);
      mesh.position.set(-3 + (i % 3) * 1.05, 0.5 + Math.floor(i / 3) * 1.02, -4);
      mesh.castShadow = mesh.receiveShadow = true;
      scene.add(mesh);
      const e = ecs.create();
      this.physics.addBody(
        ecs,
        e,
        RAPIER.RigidBodyDesc.dynamic().setLinearDamping(0.3).setAngularDamping(0.3),
        RAPIER.ColliderDesc.cuboid(0.5, 0.5, 0.5).setDensity(0.4),
        mesh,
      );
    }
  }

  private spawnPlayer(): void {
    const { ecs, scene } = this.engine;
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.5, 32, 24),
      new THREE.MeshPhysicalMaterial({
        color: 0xffd666,
        metalness: 0.2,
        roughness: 0.25,
        clearcoat: 1,
        clearcoatRoughness: 0.1,
      }),
    );
    mesh.castShadow = true;
    mesh.position.copy(SPAWN);
    scene.add(mesh);
    const entity = ecs.create();
    const rb = this.physics.addBody(
      ecs,
      entity,
      RAPIER.RigidBodyDesc.dynamic().setLinearDamping(0.6).setAngularDamping(1.2).setCcdEnabled(true),
      RAPIER.ColliderDesc.ball(0.5).setFriction(1.4).setRestitution(0.1).setDensity(1.5),
      mesh,
    );
    this.player = { entity, mesh, body: rb.body };
  }

  private spawnGems(): void {
    const { ecs, scene } = this.engine;
    const geo = new THREE.OctahedronGeometry(0.4);
    const mat = new THREE.MeshStandardMaterial({
      color: 0x5ee7ff,
      emissive: 0x1a8fb0,
      emissiveIntensity: 1.2,
      metalness: 0.4,
      roughness: 0.15,
    });
    GEM_POSITIONS.forEach((pos, i) => {
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(...pos);
      mesh.castShadow = true;
      scene.add(mesh);
      const e = ecs.create();
      ecs.add(e, Gem, { mesh, phase: i * 0.7 });
      ecs.add(e, Spin, { speed: 1.8 });
    });
  }

  private spinSystem(): System {
    return {
      name: "spin",
      update: (world, dt) => {
        const t = this.engine.time.elapsed;
        for (const e of world.query(Gem, Spin)) {
          const gem = world.get(e, Gem)!;
          gem.mesh.rotation.y += world.get(e, Spin)!.speed * dt;
          gem.mesh.position.y += Math.sin(t * 2.5 + gem.phase) * 0.004;
        }
      },
    };
  }

  fixedUpdate(dt: number): void {
    if (this.finished) return;
    const { input } = this.engine;
    const body = this.player.body;
    const pos = body.translation();

    // Déplacement relatif à la caméra.
    const fwd = this.camera.forward(this.tmp).multiplyScalar(input.move.y);
    const right = this.camera.right(this.tmp2).multiplyScalar(input.move.x);
    fwd.add(right);
    const airControl = this.grounded ? 1 : 0.35;
    const force = 14 * airControl * body.mass() * dt;
    body.applyImpulse({ x: fwd.x * force, y: 0, z: fwd.z * force }, true);

    // Vitesse horizontale maximale.
    const v = body.linvel();
    const hSpeed = Math.hypot(v.x, v.z);
    const max = 9;
    if (hSpeed > max) body.setLinvel({ x: (v.x / hSpeed) * max, y: v.y, z: (v.z / hSpeed) * max }, true);

    // Sol, coyote time et tampon de saut : sauts fiables même au tactile.
    const hit = this.physics.raycast(this.tmp.set(pos.x, pos.y, pos.z), this.down, 0.62, body);
    this.grounded = hit !== null;
    this.coyote = this.grounded ? 0.12 : Math.max(0, this.coyote - dt);
    this.jumpBuffer = Math.max(0, this.jumpBuffer - dt);
    if (this.jumpBuffer > 0 && this.coyote > 0) {
      body.setLinvel({ x: v.x, y: 0, z: v.z }, true);
      body.applyImpulse({ x: 0, y: 6.2 * body.mass(), z: 0 }, true);
      this.jumpBuffer = 0;
      this.coyote = 0;
      this.engine.audio.beep(440, 0.07, "triangle", 0.2);
    }

    this.collectGems(pos);

    if (pos.y < -15) this.respawn();
    this.elapsed += dt;
  }

  private collectGems(pos: { x: number; y: number; z: number }): void {
    const { ecs, audio, input } = this.engine;
    for (const e of ecs.query(Gem)) {
      const gem = ecs.get(e, Gem)!;
      const p = gem.mesh.position;
      if ((p.x - pos.x) ** 2 + (p.y - pos.y) ** 2 + (p.z - pos.z) ** 2 > 1.1) continue;
      this.engine.scene.remove(gem.mesh);
      ecs.destroy(e);
      this.collected += 1;
      audio.beep(880 + this.collected * 40, 0.12, "sine", 0.25);
      input.haptic(20);
      this.callbacks.onScore(this.collected, this.total);
      if (this.collected === this.total) {
        this.finished = true;
        audio.beep(1320, 0.4, "square", 0.15);
        this.callbacks.onWin(this.elapsed);
      }
    }
  }

  private respawn(): void {
    const body = this.player.body;
    body.setTranslation(SPAWN, true);
    body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    const rb = this.engine.ecs.get(this.player.entity, RigidBody);
    rb?.prevPosition.copy(SPAWN);
    this.engine.audio.beep(180, 0.25, "sawtooth", 0.15);
    this.engine.input.haptic(60);
  }

  update(dt: number, alpha: number): void {
    if (this.engine.input.pressed("jump")) this.jumpBuffer = 0.15;
    this.physics.sync(this.engine.ecs, alpha);
    this.camera.update(dt);
    // L'ombre suit le joueur : petite carte d'ombre, toujours nette autour de l'action.
    const p = this.player.mesh.position;
    this.sun.position.set(p.x + 10, p.y + 18, p.z + 8);
    this.sun.target.position.copy(p);
  }

  get time(): number {
    return this.elapsed;
  }

  get state() {
    const p = this.player.body.translation();
    return {
      collected: this.collected,
      total: this.total,
      elapsed: this.elapsed,
      grounded: this.grounded,
      player: { x: p.x, y: p.y, z: p.z },
      finished: this.finished,
    };
  }

  exit(): void {
    this.offs.forEach((off) => off());
    this.offs = [];
    this.engine.scene.environment?.dispose();
    disposeObject(this.engine.scene);
    this.engine.ecs.removeSystem("physics");
    this.engine.ecs.removeSystem("spin");
    this.engine.ecs.clear();
    this.physics.dispose();
  }
}
