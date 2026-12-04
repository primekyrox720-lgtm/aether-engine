import * as THREE from "three";
import { PostFX } from "./PostFX";
import { QUALITY_PROFILES, type QualityLevel } from "./quality";

export interface RendererOptions {
  canvas?: HTMLCanvasElement;
  container: HTMLElement;
  quality: QualityLevel;
  clearColor?: THREE.ColorRepresentation;
}

/**
 * Enveloppe du WebGLRenderer réglée pour le mobile : AgX, sRGB, ombres PCF douces,
 * DPR plafonné par palier, redimensionnement via ResizeObserver, gestion de la perte de contexte.
 */
export class Renderer {
  readonly three: THREE.WebGLRenderer;
  readonly container: HTMLElement;
  private observer?: ResizeObserver;
  private quality: QualityLevel;
  width = 1;
  height = 1;
  contextLost = false;
  postfx: PostFX | null = null;
  private postEnabled = false;
  onResize?: (width: number, height: number) => void;

  constructor(options: RendererOptions) {
    this.container = options.container;
    this.quality = options.quality;
    const profile = QUALITY_PROFILES[options.quality];
    this.three = new THREE.WebGLRenderer({
      canvas: options.canvas,
      antialias: profile.antialias,
      powerPreference: "high-performance",
      alpha: false,
      stencil: false,
    });
    this.three.outputColorSpace = THREE.SRGBColorSpace;
    this.three.toneMapping = THREE.AgXToneMapping;
    this.three.toneMappingExposure = 1;
    this.three.shadowMap.enabled = profile.shadows;
    this.three.shadowMap.type = THREE.PCFShadowMap;
    this.three.info.autoReset = false; // stats cumulées sur toutes les passes de l'image
    this.three.setClearColor(options.clearColor ?? 0x0b0d12);
    const canvas = this.three.domElement;
    canvas.style.display = "block";
    canvas.style.width = "100%";
    canvas.style.height = "100%";
    canvas.style.touchAction = "none";
    if (!options.canvas) this.container.appendChild(canvas);

    canvas.addEventListener("webglcontextlost", (e) => {
      e.preventDefault();
      this.contextLost = true;
    });
    canvas.addEventListener("webglcontextrestored", () => {
      this.contextLost = false;
    });

    this.applyQuality(options.quality);
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(this.container);
    this.resize();
  }

  applyQuality(level: QualityLevel): void {
    this.quality = level;
    const profile = QUALITY_PROFILES[level];
    this.three.setPixelRatio(Math.min(window.devicePixelRatio || 1, profile.dpr));
    this.three.shadowMap.enabled = profile.shadows;
    this.three.shadowMap.needsUpdate = true;
    this.postfx?.applyQuality(level);
    this.resize();
  }

  /** Active le pipeline photoréaliste (AO, bloom, AgX, SMAA selon le palier). */
  enablePostFX(enabled = true): void {
    this.postEnabled = enabled;
    this.three.toneMapping = enabled ? THREE.NoToneMapping : THREE.AgXToneMapping;
    if (!enabled) {
      this.postfx?.dispose();
      this.postfx = null;
    }
  }

  get qualityLevel(): QualityLevel {
    return this.quality;
  }

  resize(): void {
    const rect = this.container.getBoundingClientRect();
    this.width = Math.max(1, Math.floor(rect.width));
    this.height = Math.max(1, Math.floor(rect.height));
    this.three.setSize(this.width, this.height, false);
    this.postfx?.setSize(this.width, this.height);
    this.onResize?.(this.width, this.height);
  }

  render(scene: THREE.Scene, camera: THREE.Camera, dt = 0): void {
    if (this.contextLost) return;
    this.three.info.reset();
    const usePost = this.postEnabled && QUALITY_PROFILES[this.quality].post;
    if (usePost) {
      if (!this.postfx) {
        this.postfx = new PostFX(this.three, scene, camera, this.quality);
        this.postfx.setSize(this.width, this.height);
      }
      this.postfx.render(scene, camera, dt);
    } else {
      this.three.render(scene, camera);
    }
  }

  get stats(): { drawCalls: number; triangles: number; textures: number; geometries: number } {
    const info = this.three.info;
    return {
      drawCalls: info.render.calls,
      triangles: info.render.triangles,
      textures: info.memory.textures,
      geometries: info.memory.geometries,
    };
  }

  dispose(): void {
    this.observer?.disconnect();
    this.postfx?.dispose();
    this.three.dispose();
    this.three.domElement.remove();
  }
}

/** Configure une lumière directionnelle pour qu'elle suive une cible avec un budget d'ombre par palier. */
export function configureSunShadow(light: THREE.DirectionalLight, level: QualityLevel): void {
  const profile = QUALITY_PROFILES[level];
  light.castShadow = profile.shadows;
  light.shadow.mapSize.set(profile.shadowMapSize, profile.shadowMapSize);
  const half = profile.shadowDistance / 2;
  const cam = light.shadow.camera;
  cam.left = -half;
  cam.right = half;
  cam.top = half;
  cam.bottom = -half;
  cam.near = 0.5;
  cam.far = profile.shadowDistance * 2;
  cam.updateProjectionMatrix();
  light.shadow.bias = -0.0005;
  light.shadow.normalBias = 0.02;
  light.shadow.radius = 3;
  light.shadow.map?.dispose();
  light.shadow.map = null;
}
