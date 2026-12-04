import * as THREE from "three";
import { Assets } from "../assets/Assets";
import { Audio } from "../audio/Audio";
import { World } from "../ecs/World";
import { Input } from "../input/Input";
import { Renderer } from "../render/Renderer";
import {
  AdaptiveQuality,
  detectInitialQuality,
  readDeviceHints,
  type QualityLevel,
} from "../render/quality";
import { SceneManager, type GameScene } from "../scene/SceneManager";
import { EventBus } from "./EventBus";
import { FixedStepLoop } from "./FixedStepLoop";
import { Time } from "./Time";

export interface EngineEvents extends Record<string, unknown> {
  "quality:change": { level: QualityLevel; fps: number };
  "scene:ready": { name: string };
  "engine:pause": { paused: boolean };
  "frame:stats": FrameStats;
}

export interface FrameStats {
  fps: number;
  drawCalls: number;
  triangles: number;
  textures: number;
  entities: number;
  quality: QualityLevel;
}

export interface EngineOptions {
  container: HTMLElement;
  /** Palier forcé ; sinon détection automatique + adaptation selon les FPS. */
  quality?: QualityLevel;
  fixedStep?: number;
  clearColor?: THREE.ColorRepresentation;
}

/**
 * Point d'entrée d'Aether. Possède le rendu, la boucle, l'ECS, les entrées, l'audio
 * et les assets. Les jeux implémentent des `GameScene` et appellent `engine.scenes.change()`.
 */
export class Engine {
  readonly renderer: Renderer;
  readonly scene = new THREE.Scene();
  camera: THREE.Camera = new THREE.PerspectiveCamera(60, 1, 0.1, 500);
  readonly ecs = new World();
  readonly input = new Input();
  readonly audio = new Audio();
  readonly assets = new Assets();
  readonly events = new EventBus<EngineEvents>();
  readonly time = new Time();
  readonly loop: FixedStepLoop;
  readonly quality: AdaptiveQuality;
  readonly scenes: SceneManager;
  private raf = 0;
  private running = false;
  private _paused = false;
  private statsTimer = 0;
  private cleanup: (() => void)[] = [];

  constructor(options: EngineOptions) {
    const initial = options.quality ?? detectInitialQuality(readDeviceHints());
    this.quality = new AdaptiveQuality(initial);
    this.quality.automatic = options.quality === undefined;
    this.renderer = new Renderer({
      container: options.container,
      quality: initial,
      clearColor: options.clearColor,
    });
    this.renderer.onResize = (w, h) => {
      if (this.camera instanceof THREE.PerspectiveCamera) {
        this.camera.aspect = w / h;
        this.camera.updateProjectionMatrix();
      }
    };
    this.loop = new FixedStepLoop(options.fixedStep ?? 1 / 60);
    this.scenes = new SceneManager(this);
    this.audio.autoUnlock(options.container);

    // Pause automatique en arrière-plan : économise la batterie et évite les sauts de temps.
    const onVisibility = () => {
      if (document.hidden) {
        this.audio.suspend();
      } else {
        this.time.resetClock();
        this.loop.reset();
        this.audio.resume();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    this.cleanup.push(() => document.removeEventListener("visibilitychange", onVisibility));
  }

  get paused(): boolean {
    return this._paused;
  }

  set paused(value: boolean) {
    if (value === this._paused) return;
    this._paused = value;
    this.time.resetClock();
    this.loop.reset();
    this.events.emit("engine:pause", { paused: value });
  }

  setQuality(level: QualityLevel, automatic = false): void {
    this.quality.automatic = automatic;
    this.quality.level = level;
    this.renderer.applyQuality(level);
    this.events.emit("quality:change", { level, fps: this.quality.fps });
  }

  setCamera(camera: THREE.Camera): void {
    this.camera = camera;
    this.renderer.resize();
  }

  /** Vide la scène 3D et l'ECS (appelé entre deux scènes). */
  resetWorld(): void {
    this.ecs.clear();
    this.scene.clear();
    this.scene.environment = null;
    this.scene.background = null;
    this.scene.fog = null;
  }

  start(scene?: GameScene): Promise<void> {
    if (!this.running) {
      this.running = true;
      this.raf = requestAnimationFrame(this.frame);
    }
    return scene ? this.scenes.change(scene) : Promise.resolve();
  }

  stop(): void {
    this.running = false;
    cancelAnimationFrame(this.raf);
  }

  /** Avance la simulation sans attendre le temps réel (tests, replays, debug). */
  simulate(seconds: number): void {
    const step = this.loop.stepSeconds;
    for (let t = 0; t < seconds; t += step) this.fixedStep(step);
  }

  private fixedStep(dt: number): void {
    this.ecs.fixedUpdate(dt);
    this.scenes.active?.fixedUpdate?.(dt);
  }

  private frame = (now: number) => {
    if (!this.running) return;
    this.raf = requestAnimationFrame(this.frame);
    const dt = this.time.tick(now);
    this.input.poll();
    const active = this.scenes.active;

    if (!this._paused && active) {
      this.loop.advance(dt, (step) => this.fixedStep(step));
      this.ecs.update(dt);
    }
    active?.update?.(this._paused ? 0 : dt, this.loop.alpha);
    this.renderer.render(this.scene, this.camera, dt);

    const next = this.quality.sample(dt);
    if (next) {
      this.renderer.applyQuality(next);
      this.events.emit("quality:change", { level: next, fps: this.quality.fps });
    }

    this.statsTimer += dt;
    if (this.statsTimer >= 0.75) {
      this.statsTimer = 0;
      this.events.emit("frame:stats", {
        fps: Math.round(this.quality.fps),
        ...this.renderer.stats,
        entities: this.ecs.count,
        quality: this.quality.level,
      });
    }
  };

  dispose(): void {
    this.stop();
    this.scenes.active?.exit?.();
    this.resetWorld();
    this.cleanup.forEach((fn) => fn());
    this.input.dispose();
    this.events.clear();
    this.renderer.dispose();
  }
}
