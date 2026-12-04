export interface Vec2 {
  x: number;
  y: number;
}

/** Zone morte radiale avec remise à l'échelle : pas de dérive, sortie continue de 0 à 1. */
export function applyDeadzone(v: Vec2, deadzone = 0.15): Vec2 {
  const len = Math.hypot(v.x, v.y);
  if (len <= deadzone) return { x: 0, y: 0 };
  const clamped = Math.min(len, 1);
  const scaled = (clamped - deadzone) / (1 - deadzone);
  return { x: (v.x / len) * scaled, y: (v.y / len) * scaled };
}

/** Combine plusieurs sources d'axe et limite la longueur à 1 (pas de diagonale plus rapide). */
export function combineAxes(...axes: Vec2[]): Vec2 {
  let x = 0;
  let y = 0;
  for (const a of axes) {
    x += a.x;
    y += a.y;
  }
  const len = Math.hypot(x, y);
  return len > 1 ? { x: x / len, y: y / len } : { x, y };
}
