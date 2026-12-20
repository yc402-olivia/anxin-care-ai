import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { pwaAssets } from "./scripts/pwa-assets.mjs";

export default defineConfig({
  plugins: [react(), pwaAssets()],
  build: {
    outDir: "dist-netlify",
    emptyOutDir: true,
  },
});
