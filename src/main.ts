import { Engine, QUALITY_PROFILES, type QualityLevel } from "./engine";
import type { GemRunScene } from "./demo/GemRunScene";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const engine = new Engine({ container: $("game"), clearColor: 0x8fb7e0 });
engine.input.enableTouchJoystick($("touch-zone"));
engine.input.bindTouchButton($("jump-btn"), "jump");

const overlay = $("overlay");
const overlayText = $("overlay-text");
const startBtn = $<HTMLButtonElement>("start-btn");
const score = $("score");
const timer = $("timer");
const stats = $("stats");
const qualitySelect = $<HTMLSelectElement>("quality-select");

let scene: GemRunScene | null = null;

async function newScene(): Promise<GemRunScene> {
  // Chargement différé : le menu s'affiche avant que la physique (WASM) soit téléchargée.
  const { GemRunScene } = await import("./demo/GemRunScene");
  return new GemRunScene({
    onScore: (c, t) => (score.textContent = `Gemmes ${c} / ${t}`),
    onWin: (seconds) => {
      overlayText.innerHTML = `Bravo ! Toutes les gemmes en <strong>${seconds.toFixed(1)} s</strong>.`;
      startBtn.textContent = "Rejouer";
      overlay.hidden = false;
      engine.paused = true;
    },
    onProgress: (ratio) => {
      startBtn.textContent = `Chargement ${Math.round(ratio * 100)} %`;
    },
  });
}

async function play(): Promise<void> {
  engine.audio.unlock();
  overlay.hidden = true;
  if (!scene || !scene.state || scene.state.finished) {
    startBtn.disabled = true;
    startBtn.textContent = "Chargement…";
    overlay.hidden = false;
    scene = await newScene();
    await engine.start(scene);
    startBtn.disabled = false;
    overlay.hidden = true;
    engine.paused = false;
    return;
  }
  engine.paused = false;
}

startBtn.addEventListener("click", () => void play());
$("pause-btn").addEventListener("click", () => {
  if (!scene) return;
  engine.paused = true;
  overlayText.textContent = "Pause";
  startBtn.textContent = "Reprendre";
  overlay.hidden = false;
});

qualitySelect.addEventListener("change", () => {
  const v = qualitySelect.value;
  if (v === "auto") engine.quality.automatic = true;
  else engine.setQuality(v as QualityLevel);
});

engine.events.on("frame:stats", (s) => {
  stats.textContent = `${s.fps} fps · ${QUALITY_PROFILES[s.quality].label} · ${s.drawCalls} draw · ${(s.triangles / 1000).toFixed(1)}k tri`;
  if (scene) timer.textContent = `${scene.time.toFixed(1)} s`;
});

window.addEventListener("keydown", (e) => {
  if ((e.code === "Escape" || e.code === "KeyP") && scene && overlay.hidden) $("pause-btn").click();
});

// Démarre la boucle (rendu du décor derrière le menu).
void engine.start();

// API de debug en développement : window.__aether
if (import.meta.env.DEV) {
  Object.assign(window, {
    __aether: {
      engine,
      get state() {
        return { quality: engine.quality.level, paused: engine.paused, scene: scene?.state };
      },
      play,
      sim: (seconds: number) => engine.simulate(seconds),
      setQuality: (q: QualityLevel) => engine.setQuality(q),
    },
  });
}
