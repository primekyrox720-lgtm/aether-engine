export const QUALITY_LEVELS = ["mobile", "balanced", "ultra"] as const;
export type QualityLevel = (typeof QUALITY_LEVELS)[number];

export interface QualityProfile {
  label: string;
  /** Plafond du devicePixelRatio. */
  dpr: number;
  shadows: boolean;
  shadowMapSize: number;
  antialias: boolean;
  /** Distance max de rendu des ombres (m) : réduit le coût sur mobile. */
  shadowDistance: number;
  /** Chaîne de post-traitement (tone mapping AgX + bloom + vignette). */
  post: boolean;
  /** Occlusion ambiante N8AO (coûteuse : désactivée en mobile). */
  ao: boolean;
  halfResAO: boolean;
  /** Anticrénelage SMAA en post-traitement. */
  smaa: boolean;
  bloomIntensity: number;
}

export const QUALITY_PROFILES: Record<QualityLevel, QualityProfile> = {
  mobile: { label: "Mobile", dpr: 1, shadows: true, shadowMapSize: 1024, antialias: false, shadowDistance: 20, post: true, ao: false, halfResAO: true, smaa: false, bloomIntensity: 0.45 },
  balanced: { label: "Équilibré", dpr: 1.5, shadows: true, shadowMapSize: 2048, antialias: true, shadowDistance: 35, post: true, ao: true, halfResAO: true, smaa: true, bloomIntensity: 0.6 },
  ultra: { label: "Ultra", dpr: 2, shadows: true, shadowMapSize: 4096, antialias: true, shadowDistance: 50, post: true, ao: true, halfResAO: false, smaa: true, bloomIntensity: 0.7 },
};

export interface DeviceHints {
  width: number;
  coarsePointer: boolean;
  hardwareConcurrency: number;
  deviceMemory?: number;
}

export function readDeviceHints(): DeviceHints {
  const nav = navigator as Navigator & { deviceMemory?: number };
  return {
    width: window.innerWidth,
    coarsePointer: window.matchMedia?.("(pointer: coarse)").matches ?? false,
    hardwareConcurrency: nav.hardwareConcurrency ?? 4,
    deviceMemory: nav.deviceMemory,
  };
}

export function detectInitialQuality(hints: DeviceHints): QualityLevel {
  if (hints.coarsePointer || hints.width < 768) return "mobile";
  if ((hints.deviceMemory ?? 4) >= 8 && hints.hardwareConcurrency >= 8) return "ultra";
  return "balanced";
}

/** Ne change que d'un palier par fenêtre de mesure. Le mode manuel ne s'adapte jamais. */
export function adaptQuality(current: QualityLevel, fps: number, automatic: boolean): QualityLevel {
  if (!automatic || !Number.isFinite(fps)) return current;
  const index = QUALITY_LEVELS.indexOf(current);
  if (fps < 38 && index > 0) return QUALITY_LEVELS[index - 1] ?? current;
  if (fps > 57 && index < QUALITY_LEVELS.length - 1) return QUALITY_LEVELS[index + 1] ?? current;
  return current;
}

/** Mesure les FPS sur une fenêtre glissante et propose un palier. */
export class AdaptiveQuality {
  automatic = true;
  private frames = 0;
  private time = 0;
  private cooldown = 0;
  fps = 60;

  constructor(
    public level: QualityLevel,
    private readonly windowSeconds = 2,
    private readonly cooldownSeconds = 3,
  ) {}

  /** Renvoie le nouveau palier quand il change, sinon null. */
  sample(dt: number): QualityLevel | null {
    this.frames += 1;
    this.time += dt;
    this.cooldown = Math.max(0, this.cooldown - dt);
    if (this.time < this.windowSeconds) return null;
    this.fps = this.frames / this.time;
    this.frames = 0;
    this.time = 0;
    if (this.cooldown > 0) return null;
    const next = adaptQuality(this.level, this.fps, this.automatic);
    if (next === this.level) return null;
    this.level = next;
    this.cooldown = this.cooldownSeconds;
    return next;
  }
}
