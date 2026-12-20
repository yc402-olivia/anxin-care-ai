import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { reviewFixture } from "./review-fixture.ts";

const root = fileURLToPath(new URL("../", import.meta.url));
test("public review seed is synthetic, Taiwan-dated and independent for each visitor", () => {
  const first = reviewFixture(new Date("2026-10-27T16:00:00Z"));
  assert.equal(first.care_daily_records[0].record_date, "2026-10-28");
  assert.deepEqual(first.elderly_profiles.map(p => p.name), ["媽媽", "爸爸", "奶奶"]);
  assert.equal(first.elderly_profiles[0].emergency_phone, "");
  assert.equal(first.care_arrangements.length, 3);
  first.elderly_profiles[0].name = "changed in this visitor";
  assert.equal(reviewFixture().elderly_profiles[0].name, "媽媽");
  assert.doesNotMatch(JSON.stringify(first), /sk-proj-|sb_publishable_|sb_secret_|\.supabase\.co|@gmail\.com/);
});
test("independent review build excludes production files, forbids service connections and offers script-free reader", async () => {
  const productionFiles = ["netlify.toml", "vite.netlify.config.ts", "src/main.tsx", "app/CareCompanion.tsx"];
  const before = await Promise.all(productionFiles.map(file => readFile(path.join(root, file), "utf8")));
  execFileSync(process.execPath, [path.join(root, "node_modules/vite/bin/vite.js"), "build", "--config", "vite.review.config.ts", "--mode", "review"], { cwd: root, stdio: "pipe" });
  execFileSync(process.execPath, [path.join(root, "scripts/build-review-site.mjs")], { cwd: root, stdio: "pipe" });
  assert.deepEqual(await Promise.all(productionFiles.map(file => readFile(path.join(root, file), "utf8"))), before);
  const directory = path.join(root, "artifacts/netlify-review/site");
  const all = [];
  async function list(dir) {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const file = path.join(dir, entry.name);
      if (entry.isDirectory()) await list(file); else all.push(file);
    }
  }
  await list(directory);
  assert.ok(all.some(file => file.endsWith("/tests/preview.html")));
  assert.ok(!all.some(file => /\.(tsx?|map|sql|env)$|\/functions\/|\/\.env/.test(file)));
  const reader = await readFile(path.join(directory, "review.html"), "utf8");
  const entry = await readFile(path.join(directory, "index.html"), "utf8");
  assert.match(entry, /<script\b/);
  assert.equal(entry, await readFile(path.join(directory, "tests/preview.html"), "utf8"));
  assert.match(reader, /Classic/); assert.match(reader, /合成資料/); assert.match(reader, /媽媽/);
  assert.match(reader, /尚未回報/); assert.match(reader, /不會自動同步/);
  assert.match(reader, /登入介面 → 選擇照護對象空間/);
  assert.doesNotMatch(reader, /<script\b/i);
  const headers = await readFile(path.join(directory, "_headers"), "utf8");
  assert.match(headers, /connect-src 'self'; worker-src 'self'/); assert.match(headers, /microphone=\(\), camera=\(\)/);
  assert.match(headers, /Cache-Control: no-store/);
  assert.doesNotMatch(headers, /connect-src[^;\n]*https?:/);
  assert.match(headers, /noindex/);
  const routes = await readFile(path.join(directory, "_redirects"), "utf8");
  assert.equal(routes, "/tests/preview /index.html 200\n/tests/preview/ /index.html 200\n");
  assert.doesNotMatch(routes, /https?:|\/api\/|\/\*/);
  const config = await readFile(path.join(root, "vite.review.config.ts"), "utf8");
  assert.match(config, /envDir: false/); assert.match(config, /publicDir: false/); assert.match(config, /sourcemap: false/);
  for (const file of all.filter(file => /\.(js|html|css|txt|toml)$/.test(file))) {
    const text = await readFile(file, "utf8");
    assert.doesNotMatch(text, /sk-(?:proj-)?[A-Za-z0-9_-]{24,}|sb_(?:publishable|secret)_[A-Za-z0-9_-]+|https:\/\/[a-z0-9-]+\.supabase\.co/, path.basename(file));
  }
});
