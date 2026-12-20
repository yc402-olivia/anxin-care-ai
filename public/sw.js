/* AnxinCare build: __ANXIN_BUILD__
 * Network-only by design: no CacheStorage, IndexedDB, background queue or health data.
 * Never intercept API requests, uploads, auth, media, third-party services or assets.
 */
const offlineDocument = `<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="theme-color" content="#176B87"><title>AnxinCare｜無法連線</title><style>body{margin:0;min-height:100dvh;box-sizing:border-box;display:grid;place-items:center;padding:max(24px,env(safe-area-inset-top)) max(24px,env(safe-area-inset-right)) max(24px,env(safe-area-inset-bottom)) max(24px,env(safe-area-inset-left));font:17px/1.65 system-ui,sans-serif;color:#14212e;background:#f6f8fa}main{max-width:440px;padding:28px;background:#ffffff;border:1px solid #e2e8f0;border-radius:10px}h1{font-size:1.5em}a{display:inline-block;min-height:44px;box-sizing:border-box;padding:10px 18px;border-radius:8px;color:white;background:#176b87}a:focus-visible{outline:3px solid #176b87;outline-offset:4px}</style></head><body><main><h1>目前無法連線</h1><p>請檢查網路後再開啟 AnxinCare。為保護隱私，此 App 不提供離線照護資料或離線保存。</p><p>先前未送出的內容不代表已保存，請連線後確認紀錄。</p><a href="/">重新開啟</a></main></body></html>`;

self.addEventListener("install", event => event.waitUntil(self.skipWaiting()));
self.addEventListener("activate", event => event.waitUntil(self.clients.claim()));
self.addEventListener("fetch", event => {
  const request = event.request;
  const url = new URL(request.url);
  const page = ["/", "/index.html", "/tests/preview", "/tests/preview/", "/tests/preview.html"].includes(url.pathname);
  if (request.method !== "GET" || request.mode !== "navigate" || url.origin !== self.location.origin || !page) return;
  event.respondWith(fetch(new Request(request, { cache: "no-store" })).catch(() => new Response(offlineDocument, {
    status: 503,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'",
      "Referrer-Policy": "no-referrer",
    },
  })));
});
