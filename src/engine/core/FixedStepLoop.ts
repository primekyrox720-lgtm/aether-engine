/** Simulation déterministe, indépendante de la fréquence d'affichage. */
export class FixedStepLoop {
  private accumulator = 0;

  constructor(
    readonly stepSeconds = 1 / 60,
    private readonly maxSteps = 5,
  ) {}

  /** Fraction (0..1) du pas suivant déjà écoulée : utile pour interpoler le rendu. */
  get alpha(): number {
    return this.accumulator / this.stepSeconds;
  }

  advance(deltaSeconds: number, update: (stepSeconds: number) => void): number {
    const clamped = Math.min(Math.max(Number.isFinite(deltaSeconds) ? deltaSeconds : 0, 0), 0.1);
    this.accumulator += clamped;
    let steps = 0;
    while (this.accumulator >= this.stepSeconds && steps < this.maxSteps) {
      update(this.stepSeconds);
      this.accumulator -= this.stepSeconds;
      steps += 1;
    }
    // Spirale de la mort : on abandonne le retard plutôt que de geler l'appareil.
    if (steps === this.maxSteps) this.accumulator = 0;
    return steps;
  }

  reset(): void {
    this.accumulator = 0;
  }
}
