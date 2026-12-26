import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
import { pwaAssets, pwaAssetFiles } from "../scripts/pwa-assets.mjs";

const root = new URL("../", import.meta.url);
const read = name => readFile(new URL(name, root), "utf8");

test("manifest and existing-brand icons support standalone installation without orientation lock", async () => {
  const manifest = JSON.parse(await read("public/manifest.webmanifest"));
  assert.equal(manifest.name, "AnxinCare");
  assert.equal(manifest.id, "/"); assert.equal(manifest.scope, "/"); assert.equal(manifest.start_url, "/");
  assert.equal(manifest.display, "standalone");
  assert.equal(manifest.theme_color.toLowerCase(), "#176b87");
  assert.equal(manifest.background_color.toLowerCase(), "#f6f8fa");
  assert.equal(manifest.orientation, undefined);
  assert.ok(manifest.icons.some(icon => icon.purpose === "maskable"));
  for (const icon of [...manifest.icons, { src: "/icons/apple-touch-icon.png", sizes: "180x180" }]) {
    const png = await readFile(new URL(`public${icon.src}`, root));
    assert.equal(png.subarray(1, 4).toString(), "PNG");
    assert.equal(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`, icon.sizes);
  }
  for (const file of ["index.html", "tests/preview.html"]) {
    const html = await read(file);
    assert.match(html, /viewport-fit=cover/); assert.match(html, /rel="manifest"/);
    assert.match(html, /apple-touch-icon/); assert.doesNotMatch(html, /user-scalable=no|maximum-scale=1/);
  }
});

async function worker(fetchImpl = async () => new Response("fresh", { status: 200 })) {
  const events = new Map();
  let skip = 0, claim = 0;
  const calls = [];
  class NetworkRequest { constructor(request, options) { Object.assign(this, request, options); } }
  const self = {
    location: { origin: "https://app.example" },
    addEventListener: (name, handler) => events.set(name, handler),
    skipWaiting: async () => { skip++; },
    clients: { claim: async () => { claim++; } },
  };
  vm.runInNewContext(await read("public/sw.js"), {
    self, URL, Request: NetworkRequest, Response,
    fetch: async request => { calls.push(request); return fetchImpl(request); },
    // Access would throw: none of these may be used to persist private responses.
    get caches() { throw Error("CacheStorage forbidden"); },
    get indexedDB() { throw Error("IndexedDB forbidden"); },
  });
  return { events, calls, lifecycle: () => ({ skip, claim }), request(url, options = {}) {
    let response;
    events.get("fetch")({ request: { url, method: "GET", mode: "navigate", ...options }, respondWith: value => { response = value; } });
    return response;
  } };
}

test("worker activates updates without a page reload or touching user storage", async () => {
  const sw = await worker();
  for (const name of ["install", "activate"]) {
    let promise; sw.events.get(name)({ waitUntil: value => { promise = value; } }); await promise;
  }
  assert.deepEqual(sw.lifecycle(), { skip: 1, claim: 1 });
  const client = await read("app/pwa/PwaSupport.tsx");
  assert.match(client, /updateViaCache: "none"/);
  assert.match(client, /未儲存的輸入不會保留/);
  assert.equal((client.match(/location.reload\(/g) || []).length, 1);
  assert.match(client, /onClick=\{\(\) => window.location.reload\(\)\}/);
  assert.doesNotMatch(client, /caches\.|indexedDB|localStorage|setInterval/);
});

test("private API, auth, media, assets and external origins are not intercepted", async () => {
  const sw = await worker();
  for (const [url, options] of [
    ["https://app.example/api/config", {}], ["https://app.example/api/elders", {}],
    ["https://app.example/api/analyze-audio", { method: "POST" }],
    ["https://database.example/rest/v1/elderly_profiles", {}],
    ["https://app.example/auth/callback", {}], ["https://app.example/private.pdf", {}],
    ["https://app.example/assets/app.js", {}], ["https://app.example/", { mode: "cors" }],
    ["https://app.example/", { method: "POST" }],
  ]) assert.equal(sw.request(url, options), undefined, url);
  assert.equal(sw.calls.length, 0);
});

test("navigation is network-only and failures return generic non-persistent HTML without identifiers", async () => {
  const online = await worker();
  assert.equal(await (await online.request("https://app.example/")).text(), "fresh");
  assert.equal(online.calls[0].cache, "no-store");
  const offline = await worker(async () => { throw new TypeError("network failure"); });
  const response = await offline.request("https://app.example/?code=private-token&elder_id=private-id");
  assert.equal(response.status, 503);
  assert.equal(response.headers.get("cache-control"), "no-store");
  const body = await response.text();
  assert.match(body, /目前無法連線/); assert.match(body, /不提供離線照護資料/);
  assert.doesNotMatch(body, /private-token|private-id|<script/);
});

test("all existing preview aliases are eligible for the same offline navigation fallback", async () => {
  const sw = await worker(async () => { throw new TypeError("offline"); });
  for (const route of ["/", "/index.html", "/tests/preview", "/tests/preview/", "/tests/preview.html"]) {
    const response = await sw.request(`https://app.example${route}`);
    assert.equal(response.status, 503, route);
    assert.equal(response.headers.get("cache-control"), "no-store");
  }
});

test("build stamps change with app content and only explicit PWA assets are emitted", async () => {
  async function build(code) {
    const output = [];
    await pwaAssets().generateBundle.call({ emitFile: file => output.push(file) }, {}, { "app.js": { type: "chunk", code } });
    return output;
  }
  const first = await build("version-one");
  const second = await build("version-two");
  assert.deepEqual(first.map(file => file.fileName), pwaAssetFiles);
  assert.notEqual(first.find(file => file.fileName === "sw.js").source, second.find(file => file.fileName === "sw.js").source);
  assert.doesNotMatch(first.find(file => file.fileName === "sw.js").source, /__ANXIN_BUILD__/);
  const headers = await read("netlify.toml");
  assert.match(headers, /Cache-Control = "no-store"/);
  // The production site declares its public client configuration. Never allow privileged keys.
  assert.doesNotMatch(headers, /sb_secret_|service_role|SUPABASE_SECRET_KEY|OPENAI_API_KEY/i);
  for (const entry of headers.matchAll(/^\s*(SUPABASE_\w+)\s*=\s*(.+)$/gm)) {
    assert.ok(["SUPABASE_URL","SUPABASE_PUBLISHABLE_KEY"].includes(entry[1]));
    assert.match(entry[2], entry[1] === "SUPABASE_URL" ? /^"https:\/\/[a-z0-9]+\.supabase\.co"$/ : /^"sb_publishable_[\w-]+"$/);
  }
  assert.doesNotMatch(await read("vite.review.config.ts"), /SUPABASE_|\.supabase\.co/);
});

test("compatibility rules preserve theme, zoom and desktop layout while accommodating keyboard and safe area", async () => {
  const css = await read("app/pwa/compatibility.css");
  assert.match(css, /safe-area-inset-top/); assert.match(css, /safe-area-inset-bottom/);
  assert.match(css, /--app-visible-height/); assert.match(css, /data-app-keyboard="open"/);
  assert.match(css, /@media \(max-width: 700px\)/);
  assert.doesNotMatch(css, /overflow-x:\s*hidden|--brand:|font-family:|grid-template-columns:/);
});
