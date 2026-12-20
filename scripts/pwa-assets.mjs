import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

// Explicit allowlist: the review build must never copy the entire production public directory.
export const pwaAssetFiles = ["manifest.webmanifest", "favicon.svg", "sw.js", "icons/app-192.png", "icons/app-512.png", "icons/app-maskable-512.png", "icons/apple-touch-icon.png"];

export function pwaAssets() {
  return {
    name: "anxincare-network-only-pwa",
    apply: "build",
    async generateBundle(_options, bundle) {
      const hash = createHash("sha256");
      for (const key of Object.keys(bundle).sort()) {
        const output = bundle[key];
        hash.update(key).update(output.type === "chunk" ? output.code : output.source);
      }
      for (const file of pwaAssetFiles) hash.update(await readFile(new URL(`../public/${file}`, import.meta.url)));
      const version = hash.digest("hex").slice(0, 20);
      for (const file of pwaAssetFiles) {
        let source = await readFile(new URL(`../public/${file}`, import.meta.url));
        if (file === "sw.js") source = source.toString().replace("__ANXIN_BUILD__", version);
        this.emitFile({ type: "asset", fileName: file, source });
      }
    },
  };
}

// Native-compatible icons derived from the existing icon. No new logo or design.
export async function generatePwaIcons() {
  const { default: sharp } = await import("sharp");
  const { mkdir } = await import("node:fs/promises");
  const directory = new URL("../public/icons/", import.meta.url);
  await mkdir(directory, { recursive: true });
  const svg = await readFile(new URL("../public/favicon.svg", import.meta.url));
  for (const [name, size] of [["app-192.png", 192], ["app-512.png", 512], ["apple-touch-icon.png", 180]]) {
    await sharp(svg).resize(size, size).flatten({ background: "#F8FAFA" }).png().toFile(fileURLToPath(new URL(name, directory)));
  }
  const inner = await sharp(svg).resize(360, 360).png().toBuffer();
  await sharp({ create: { width: 512, height: 512, channels: 4, background: "#187d75" } }).composite([{ input: inner, gravity: "center" }]).png().toFile(fileURLToPath(new URL("app-maskable-512.png", directory)));
}
