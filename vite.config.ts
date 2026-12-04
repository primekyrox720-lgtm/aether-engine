import { defineConfig } from "vite";

export default defineConfig({
  build: {
    target: "es2022",
    chunkSizeWarningLimit: 2500,
    rollupOptions: {
      output: {
        // Three.js et Rapier (WASM intégré) dans des fichiers séparés, mis en cache indépendamment du jeu.
        manualChunks: (id) => {
          if (id.includes("@dimforge/rapier3d")) return "rapier";
          if (id.includes("node_modules/three")) return "three";
          return undefined;
        },
      },
    },
  },
  test: { environment: "jsdom", include: ["tests/**/*.test.ts"] },
} as never);
