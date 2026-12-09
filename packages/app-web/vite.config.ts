import { defineConfig } from "vite";
import { levelEditorPlugin } from "../../tools/level-editor/src/vite-plugin.js";

export default defineConfig({
  // Relative asset paths so the same build works from itch.io, a static
  // folder, or a GitHub Pages sub-path such as /pr-preview/pr-12/.
  base: "./",
  // Dev server only: lets the level editor (/editor.html) save challenge JSON.
  plugins: [levelEditorPlugin()],
  // Sprites and assets/manifest.json are served as-is from the repo's assets/ folder.
  publicDir: "../../assets",
  build: {
    // Only the game. viewer.html (the dev machine viewer) and editor.html (the
    // level editor) are served by `npm run dev` but never shipped.
    rollupOptions: { input: "index.html" },
    outDir: "dist",
    emptyOutDir: true,
    chunkSizeWarningLimit: 4608, // Rapier's deterministic build inlines its WASM
  },
});
