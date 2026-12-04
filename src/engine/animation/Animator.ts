import * as THREE from "three";

/**
 * Machine d'animation simple au-dessus d'AnimationMixer : fondus enchaînés par nom,
 * animations uniques (saut, coup) qui reviennent automatiquement à la boucle précédente.
 */
export class Animator {
  readonly mixer: THREE.AnimationMixer;
  private actions = new Map<string, THREE.AnimationAction>();
  private current: THREE.AnimationAction | null = null;
  currentName = "";

  constructor(root: THREE.Object3D, clips: THREE.AnimationClip[]) {
    this.mixer = new THREE.AnimationMixer(root);
    for (const clip of clips) this.actions.set(clip.name, this.mixer.clipAction(clip));
  }

  get names(): string[] {
    return [...this.actions.keys()];
  }

  has(name: string): boolean {
    return this.actions.has(name);
  }

  /** Passe en douceur à l'animation `name` (en boucle par défaut). */
  play(name: string, options: { fade?: number; loop?: boolean; timeScale?: number } = {}): void {
    const next = this.actions.get(name);
    if (!next) return;
    if (options.timeScale !== undefined) next.timeScale = options.timeScale;
    if (next === this.current) return;
    const fade = options.fade ?? 0.2;
    next.reset();
    next.setLoop(options.loop === false ? THREE.LoopOnce : THREE.LoopRepeat, Infinity);
    next.clampWhenFinished = options.loop === false;
    next.enabled = true;
    next.setEffectiveWeight(1);
    if (this.current) next.crossFadeFrom(this.current, fade, true);
    next.play();
    this.current = next;
    this.currentName = name;
  }

  setTimeScale(scale: number): void {
    if (this.current) this.current.timeScale = scale;
  }

  update(dt: number): void {
    this.mixer.update(dt);
  }

  dispose(): void {
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.mixer.getRoot());
  }
}
