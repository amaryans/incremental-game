import { defineConfig } from "vite";

export default defineConfig({
  // Relative asset paths so the same build works from itch.io, a static
  // folder, or a GitHub Pages sub-path such as /pr-preview/pr-12/.
  base: "./",
  build: {
    outDir: "dist",
    emptyOutDir: true,
  },
});
