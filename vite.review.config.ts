import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { pwaAssets } from "./scripts/pwa-assets.mjs";

// Separate static build: never reuse the production entry, functions, env files or output directory.
export default defineConfig({
  plugins: [react(), pwaAssets()],
  publicDir: false,
  envDir: false,
  build: {
    outDir: "artifacts/netlify-review/site",
    emptyOutDir: true,
    sourcemap: false,
    rollupOptions: { input: "tests/preview.html" },
  },
});
