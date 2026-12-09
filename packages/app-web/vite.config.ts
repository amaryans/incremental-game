import { defineConfig } from "vite";

export default defineConfig({
  // Relative asset paths so the same build works from itch.io, a static
  // folder, or a GitHub Pages sub-path such as /pr-preview/pr-12/.
  base: "./",
  // Sprites and assets/manifest.json are served as-is from the repo's assets/ folder.
  publicDir: "../../assets",
  build: {
    outDir: "dist",
    emptyOutDir: true,
    chunkSizeWarningLimit: 4096, // Rapier's deterministic build inlines its WASM
  },
});
