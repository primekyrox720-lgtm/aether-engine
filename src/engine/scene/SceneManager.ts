import type { Engine } from "../core/Engine";

/** Un niveau, un menu, un écran de chargement… */
export interface GameScene {
  readonly name: string;
  /** Peut être asynchrone (chargement d'assets, init physique). */
  enter(engine: Engine): void | Promise<void>;
  fixedUpdate?(dt: number): void;
  update?(dt: number, alpha: number): void;
  exit?(): void;
}

export class SceneManager {
  private current: GameScene | null = null;
  private loading = false;

  constructor(private readonly engine: Engine) {}

  get active(): GameScene | null {
    return this.loading ? null : this.current;
  }

  async change(next: GameScene): Promise<void> {
    this.loading = true;
    this.current?.exit?.();
    this.engine.resetWorld();
    this.current = next;
    try {
      await next.enter(this.engine);
      this.engine.events.emit("scene:ready", { name: next.name });
    } finally {
      this.loading = false;
    }
  }
}
