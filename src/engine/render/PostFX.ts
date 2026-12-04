import * as THREE from "three";
import {
  BloomEffect,
  EffectComposer,
  EffectPass,
  RenderPass,
  SMAAEffect,
  SMAAPreset,
  ToneMappingEffect,
  ToneMappingMode,
  VignetteEffect,
} from "postprocessing";
import { N8AOPostPass } from "n8ao";
import { QUALITY_PROFILES, type QualityLevel } from "./quality";

/**
 * Pipeline photoréaliste par palier :
 * rendu HDR (half float) → N8AO (occlusion ambiante) → bloom mipmap → tone mapping AgX + vignette → SMAA.
 * Le tone mapping se fait ici : le WebGLRenderer passe en NoToneMapping quand le pipeline est actif.
 */
export class PostFX {
  readonly composer: EffectComposer;
  readonly bloom: BloomEffect;
  readonly toneMapping: ToneMappingEffect;
  readonly vignette: VignetteEffect;
  private renderPass: RenderPass;
  private ao: N8AOPostPass | null = null;
  private gradePass: EffectPass;
  private smaaPass: EffectPass;
  private scene: THREE.Scene;
  private camera: THREE.Camera;
  private level: QualityLevel;
  private width = 1;
  private height = 1;

  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.Camera,
    level: QualityLevel,
  ) {
    this.scene = scene;
    this.camera = camera;
    this.level = level;
    this.composer = new EffectComposer(renderer, { frameBufferType: THREE.HalfFloatType, multisampling: 0 });
    this.renderPass = new RenderPass(scene, camera);
    this.bloom = new BloomEffect({
      intensity: 0.6,
      luminanceThreshold: 0.82,
      luminanceSmoothing: 0.25,
      mipmapBlur: true,
      radius: 0.7,
    });
    this.toneMapping = new ToneMappingEffect({ mode: ToneMappingMode.AGX });
    this.vignette = new VignetteEffect({ darkness: 0.38, offset: 0.32 });
    this.gradePass = new EffectPass(camera, this.bloom, this.toneMapping, this.vignette);
    this.smaaPass = new EffectPass(camera, new SMAAEffect({ preset: SMAAPreset.MEDIUM }));
    this.rebuild();
  }

  private createAO(): N8AOPostPass {
    const ao = new N8AOPostPass(this.scene, this.camera, this.width, this.height);
    ao.configuration.aoRadius = 1.2;
    ao.configuration.distanceFalloff = 0.8;
    ao.configuration.intensity = 2.2;
    ao.configuration.gammaCorrection = false; // le tone mapping vient après
    ao.configuration.halfRes = QUALITY_PROFILES[this.level].halfResAO;
    ao.configuration.depthAwareUpsampling = true;
    ao.setQualityMode(this.level === "ultra" ? "Medium" : "Performance");
    return ao;
  }

  /** Recompose la chaîne selon le palier courant. */
  private rebuild(): void {
    const profile = QUALITY_PROFILES[this.level];
    this.composer.removeAllPasses();
    this.ao?.dispose();
    this.ao = null;
    this.composer.addPass(this.renderPass);
    if (profile.ao) {
      this.ao = this.createAO();
      this.composer.addPass(this.ao);
    }
    this.bloom.intensity = profile.bloomIntensity;
    this.composer.addPass(this.gradePass);
    if (profile.smaa) this.composer.addPass(this.smaaPass);
    this.gradePass.renderToScreen = !profile.smaa;
    this.smaaPass.renderToScreen = profile.smaa;
    this.composer.setSize(this.width, this.height, false);
  }

  applyQuality(level: QualityLevel): void {
    if (level === this.level) return;
    this.level = level;
    this.rebuild();
  }

  setSize(width: number, height: number): void {
    this.width = width;
    this.height = height;
    this.composer.setSize(width, height, false);
  }

  render(scene: THREE.Scene, camera: THREE.Camera, dt: number): void {
    if (scene !== this.scene || camera !== this.camera) {
      this.scene = scene;
      this.camera = camera;
      this.composer.setMainScene(scene);
      this.composer.setMainCamera(camera);
      if (this.ao) this.rebuild();
    }
    this.composer.render(dt);
  }

  dispose(): void {
    this.ao?.dispose();
    this.composer.dispose();
  }
}
