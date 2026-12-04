/**
 * Audio Web minimal : déverrouillage au premier geste (obligatoire sur iOS/Android),
 * sons décodés en cache, volume maître, et bips synthétiques pour prototyper sans fichiers.
 */
export class Audio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private buffers = new Map<string, Promise<AudioBuffer>>();
  muted = false;

  /** À brancher sur le premier pointerdown/keydown. */
  unlock(): void {
    if (!this.ctx) {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      this.ctx = new Ctor();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.6;
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === "suspended") void this.ctx.resume();
  }

  /** Installe le déverrouillage automatique sur le premier geste utilisateur. */
  autoUnlock(target: EventTarget = window): void {
    const handler = () => {
      this.unlock();
      target.removeEventListener("pointerdown", handler);
      target.removeEventListener("keydown", handler);
    };
    target.addEventListener("pointerdown", handler);
    target.addEventListener("keydown", handler);
  }

  set volume(v: number) {
    if (this.master) this.master.gain.value = Math.max(0, Math.min(1, v));
  }

  load(url: string): Promise<AudioBuffer> {
    let p = this.buffers.get(url);
    if (!p) {
      p = fetch(url)
        .then((r) => r.arrayBuffer())
        .then((data) => {
          if (!this.ctx) throw new Error("Audio non déverrouillé");
          return this.ctx.decodeAudioData(data);
        });
      this.buffers.set(url, p);
    }
    return p;
  }

  async play(url: string, volume = 1): Promise<void> {
    if (!this.ctx || !this.master || this.muted) return;
    const buffer = await this.load(url);
    const src = this.ctx.createBufferSource();
    const gain = this.ctx.createGain();
    gain.gain.value = volume;
    src.buffer = buffer;
    src.connect(gain).connect(this.master);
    src.start();
  }

  /** Bip synthétique (pas d'asset requis). */
  beep(frequency = 660, duration = 0.08, type: OscillatorType = "sine", volume = 0.3): void {
    if (!this.ctx || !this.master || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(frequency, t);
    osc.frequency.exponentialRampToValueAtTime(frequency * 1.5, t + duration);
    gain.gain.setValueAtTime(volume, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    osc.connect(gain).connect(this.master);
    osc.start(t);
    osc.stop(t + duration + 0.02);
  }

  suspend(): void {
    void this.ctx?.suspend();
  }

  resume(): void {
    if (this.ctx?.state === "suspended") void this.ctx.resume();
  }
}
