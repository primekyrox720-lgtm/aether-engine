/** Horloge du moteur. `scale` permet le ralenti ou la pause (0). */
export class Time {
  elapsed = 0;
  delta = 0;
  frame = 0;
  scale = 1;
  private last = -1;

  tick(nowMs: number): number {
    const raw = this.last < 0 ? 0 : (nowMs - this.last) / 1000;
    this.last = nowMs;
    this.delta = Math.min(Math.max(raw, 0), 0.1) * this.scale;
    this.elapsed += this.delta;
    this.frame += 1;
    return this.delta;
  }

  /** À appeler après une mise en arrière-plan pour éviter un saut de temps. */
  resetClock(): void {
    this.last = -1;
  }
}
