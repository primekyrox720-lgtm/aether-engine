import type { Vec2 } from "./axis";

export interface VirtualJoystickOptions {
  /** Zone tactile (par défaut : moitié gauche de l'écran). */
  zone: HTMLElement;
  radius?: number;
}

/**
 * Joystick flottant : il apparaît là où le pouce se pose, ce qui convient mieux
 * aux tailles d'écran variées qu'un joystick fixe.
 */
export class VirtualJoystick {
  readonly value: Vec2 = { x: 0, y: 0 };
  private pointerId: number | null = null;
  private origin: Vec2 = { x: 0, y: 0 };
  private readonly radius: number;
  private readonly base: HTMLDivElement;
  private readonly knob: HTMLDivElement;
  private readonly zone: HTMLElement;

  constructor(options: VirtualJoystickOptions) {
    this.zone = options.zone;
    this.radius = options.radius ?? 56;
    this.base = document.createElement("div");
    this.knob = document.createElement("div");
    this.base.className = "aether-joystick";
    this.knob.className = "aether-joystick-knob";
    Object.assign(this.base.style, {
      position: "absolute",
      width: `${this.radius * 2}px`,
      height: `${this.radius * 2}px`,
      marginLeft: `${-this.radius}px`,
      marginTop: `${-this.radius}px`,
      borderRadius: "50%",
      border: "2px solid rgba(255,255,255,0.35)",
      background: "rgba(255,255,255,0.08)",
      display: "none",
      pointerEvents: "none",
    } satisfies Partial<CSSStyleDeclaration>);
    Object.assign(this.knob.style, {
      position: "absolute",
      left: "50%",
      top: "50%",
      width: "44%",
      height: "44%",
      transform: "translate(-50%, -50%)",
      borderRadius: "50%",
      background: "rgba(255,255,255,0.55)",
    } satisfies Partial<CSSStyleDeclaration>);
    this.base.appendChild(this.knob);
    this.zone.appendChild(this.base);
    this.zone.addEventListener("pointerdown", this.onDown);
    window.addEventListener("pointermove", this.onMove);
    window.addEventListener("pointerup", this.onUp);
    window.addEventListener("pointercancel", this.onUp);
  }

  get active(): boolean {
    return this.pointerId !== null;
  }

  private onDown = (e: PointerEvent) => {
    if (this.pointerId !== null) return;
    if (e.pointerType === "mouse") return; // la souris passe par le clavier
    this.pointerId = e.pointerId;
    const rect = this.zone.getBoundingClientRect();
    this.origin = { x: e.clientX, y: e.clientY };
    this.base.style.left = `${e.clientX - rect.left}px`;
    this.base.style.top = `${e.clientY - rect.top}px`;
    this.base.style.display = "block";
    e.preventDefault();
  };

  private onMove = (e: PointerEvent) => {
    if (e.pointerId !== this.pointerId) return;
    let dx = e.clientX - this.origin.x;
    let dy = e.clientY - this.origin.y;
    const len = Math.hypot(dx, dy);
    if (len > this.radius) {
      dx = (dx / len) * this.radius;
      dy = (dy / len) * this.radius;
    }
    this.value.x = dx / this.radius;
    this.value.y = -dy / this.radius; // haut = +y
    this.knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
  };

  private onUp = (e: PointerEvent) => {
    if (e.pointerId !== this.pointerId) return;
    this.pointerId = null;
    this.value.x = 0;
    this.value.y = 0;
    this.base.style.display = "none";
    this.knob.style.transform = "translate(-50%, -50%)";
  };

  dispose(): void {
    this.zone.removeEventListener("pointerdown", this.onDown);
    window.removeEventListener("pointermove", this.onMove);
    window.removeEventListener("pointerup", this.onUp);
    window.removeEventListener("pointercancel", this.onUp);
    this.base.remove();
  }
}
