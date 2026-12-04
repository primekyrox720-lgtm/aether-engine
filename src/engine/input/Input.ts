import { applyDeadzone, combineAxes, type Vec2 } from "./axis";
import { VirtualJoystick } from "./VirtualJoystick";

export type ActionBindings = Record<string, string[]>;

export const DEFAULT_BINDINGS: ActionBindings = {
  jump: ["Space"],
  action: ["KeyE", "Enter"],
  pause: ["Escape", "KeyP"],
};

/**
 * Entrées unifiées : clavier, manette (Gamepad API), joystick tactile et boutons tactiles.
 * Le gameplay lit seulement `move`, `isDown(action)` et `pressed(action)`.
 */
export class Input {
  private keys = new Set<string>();
  /** Touches/boutons appuyés depuis le dernier poll : un tap très court n'est jamais perdu, même à bas FPS. */
  private tappedKeys = new Set<string>();
  private tappedActions = new Set<string>();
  private touchActions = new Set<string>();
  private prevActions = new Set<string>();
  private currActions = new Set<string>();
  private joystick?: VirtualJoystick;
  private cleanup: (() => void)[] = [];
  move: Vec2 = { x: 0, y: 0 };

  constructor(private bindings: ActionBindings = DEFAULT_BINDINGS) {
    const down = (e: KeyboardEvent) => {
      this.keys.add(e.code);
      this.tappedKeys.add(e.code);
      if (e.code === "Space" || e.code.startsWith("Arrow")) e.preventDefault();
    };
    const up = (e: KeyboardEvent) => this.keys.delete(e.code);
    const blur = () => {
      this.keys.clear();
      this.touchActions.clear();
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    this.cleanup.push(() => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
    });
  }

  /** Active le joystick tactile dans `zone`. */
  enableTouchJoystick(zone: HTMLElement, radius?: number): VirtualJoystick {
    this.joystick = new VirtualJoystick({ zone, radius });
    return this.joystick;
  }

  /** Relie un élément DOM (bouton tactile) à une action. */
  bindTouchButton(element: HTMLElement, action: string): void {
    const press = (e: PointerEvent) => {
      e.preventDefault();
      e.stopPropagation();
      this.touchActions.add(action);
      this.tappedActions.add(action);
      element.setPointerCapture?.(e.pointerId);
      element.dataset.pressed = "true";
    };
    const release = () => {
      this.touchActions.delete(action);
      delete element.dataset.pressed;
    };
    element.addEventListener("pointerdown", press);
    element.addEventListener("pointerup", release);
    element.addEventListener("pointercancel", release);
    element.addEventListener("lostpointercapture", release);
    this.cleanup.push(() => {
      element.removeEventListener("pointerdown", press);
      element.removeEventListener("pointerup", release);
      element.removeEventListener("pointercancel", release);
      element.removeEventListener("lostpointercapture", release);
    });
  }

  /** À appeler une fois par image, avant le gameplay. */
  poll(): void {
    const k = (code: string) => (this.keys.has(code) ? 1 : 0);
    const keyboard: Vec2 = {
      x: k("KeyD") + k("ArrowRight") - k("KeyA") - k("ArrowLeft") - k("KeyQ"),
      y: k("KeyW") + k("ArrowUp") + k("KeyZ") - k("KeyS") - k("ArrowDown"),
    };
    let pad: Vec2 = { x: 0, y: 0 };
    const padButtons = new Set<string>();
    const gamepads = typeof navigator.getGamepads === "function" ? navigator.getGamepads() : [];
    for (const gp of gamepads) {
      if (!gp) continue;
      pad = applyDeadzone({ x: gp.axes[0] ?? 0, y: -(gp.axes[1] ?? 0) });
      if (gp.buttons[0]?.pressed) padButtons.add("jump");
      if (gp.buttons[2]?.pressed) padButtons.add("action");
      if (gp.buttons[9]?.pressed) padButtons.add("pause");
      break;
    }
    const stick = this.joystick ? applyDeadzone(this.joystick.value, 0.12) : { x: 0, y: 0 };
    this.move = combineAxes(keyboard, pad, stick);

    this.prevActions = this.currActions;
    this.currActions = new Set([...this.touchActions, ...this.tappedActions, ...padButtons]);
    for (const [action, codes] of Object.entries(this.bindings)) {
      if (codes.some((c) => this.keys.has(c) || this.tappedKeys.has(c))) this.currActions.add(action);
    }
    this.tappedKeys.clear();
    this.tappedActions.clear();
  }

  isDown(action: string): boolean {
    return this.currActions.has(action);
  }

  /** Vrai seulement à l'image où l'action commence. */
  pressed(action: string): boolean {
    return this.currActions.has(action) && !this.prevActions.has(action);
  }

  /** Vibration courte si l'appareil la supporte (Android surtout). */
  haptic(ms = 15): void {
    navigator.vibrate?.(ms);
  }

  dispose(): void {
    this.cleanup.forEach((fn) => fn());
    this.joystick?.dispose();
  }
}
