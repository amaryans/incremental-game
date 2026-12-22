import { defineConfig } from "vite";

export default defineConfig({
  // Relative paths, so the room works from any folder (GitHub Pages serves it at /room/).
  base: "./",
  server: { port: 5174 },
  build: { chunkSizeWarningLimit: 4608 }, // Rapier's deterministic build inlines its WASM
});
