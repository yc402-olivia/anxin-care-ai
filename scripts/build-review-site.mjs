import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { copyFile, mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { reviewFixture } from "../tests/review-fixture.ts";

const root = fileURLToPath(new URL("../", import.meta.url));
const destination = path.join(root, "artifacts/netlify-review/site");
const buildTime = new Date();
const escape = value => String(value).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const files = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard", "app/globals.css", "app/care", "app/pwa", "public/manifest.webmanifest", "public/sw.js", "public/icons", "tests/preview.html", "tests/preview.tsx", "tests/review-fixture.ts", "tests/part2-demo-service.ts", "vite.review.config.ts", "scripts/pwa-assets.mjs", "scripts/build-review-site.mjs"], { cwd: root, encoding: "utf8" }).trim().split("\n").sort();
const hash = createHash("sha256");
for (const file of files) hash.update(file).update(await readFile(path.join(root, file)));
const fingerprint = hash.digest("hex").slice(0, 16);
const branch = execFileSync("git", ["branch", "--show-current"], { cwd: root, encoding: "utf8" }).trim();
const baseCommit = execFileSync("git", ["rev-parse", "--short", "HEAD"], { cwd: root, encoding: "utf8" }).trim();
const data = reviewFixture(buildTime);
let screenshot = "";
for (const [name, label] of [["strict-overview-light", "桌面總覽・淺色"], ["strict-overview-dark", "桌面總覽・深色"], ["strict-phone", "手機總覽"]]) {
  try {
    await copyFile(path.join(root, `artifacts/netlify-review/screens/${name}.jpg`), path.join(destination, `screen-${name}.jpg`));
    screenshot += `<figure><img src="/screen-${name}.jpg" alt="${label}：全部為合成資料" loading="lazy"><figcaption>${label}，僅供測試的固定畫面快照，非即時同步。</figcaption></figure>`;
  } catch (error) { if (error.code !== "ENOENT") throw error; }
}
const notes = [
  "依最新要求，空間清單、首頁、設定與帳號已移除人物照片、姓名縮寫頭像及帳號人像圖示；姓名、角色、成員權限與操作功能保留。沒有刪除任何照護資料。",
  "總覽為唯讀：任務、用藥、健康指標和下次回診的卡片會帶到正確的管理頁、日期或紀錄。狀態取自同一份安排、回報與量測，並非健康判斷。",
  "照護計畫管理一般任務；用藥管理負責用藥與服藥回報；行事曆只管理原生行程，並唯讀同步其他安排。不重複建立活動。",
  "桌面用左側導覽，手機與平板用底部導覽；同一套資料與權限。通知旁的主題開關及設定中的外觀選擇只更換配色。",
  "PWA Manifest、青綠雙心圖示、獨立視窗、Safe Area、安裝說明與更新提醒已整合；Service Worker不快取健康資料，無完整離線模式。真機安裝及未具備的瀏覽器仍待驗收。本階段只有本機建置，未部署。",
  "健康頁支援血壓、心跳、體重、血氧、血糖、體溫及呼吸頻率。保留原始讀值與單位；未驗證或量測失敗不納入平均。用合成資料可測試成人參考提示；未通過醫療審核，不是正式臨床警示。",
  "AI 快速紀錄僅模擬開始／停止與固定文字、分類；草稿須在照護紀錄確認後才能儲存。不使用麥克風，不連 AI，也不推測藥名或劑量。正式日常語音 API 尚未接通。",
  "管理者可測試成員角色、邀請及指派介面；照顧者不顯示管理入口。正式 API 與 Migration 有身分、權限、撤銷與稽核檢查，但尚未套用遠端資料庫或驗收遠端帳號。",
  "邀請設計為已註冊帳號 UUID 的站內邀請，受邀者接受後，照顧者仍須獲指派。沒有 Email 寄送、公開加入碼或自動升權。家庭可能有多位照護對象，管理者權限適用該家庭；舊版唯讀成員保留。",
  "這是獨立開發預覽，不是正式網站；只有合成資料，不連正式 Supabase、登入、AI、音訊或醫療文件服務。",
  "入口流程：登入介面 → 選擇照護對象空間 → 點選卡片進入首頁。預覽的真實 Email 表單停用，需點選清楚標示的測試體驗入口，不會寄信或偽造正式登入。",
  "互動操作只保存在各自瀏覽器 localStorage；不是多人同步、正式持久化或正式 RLS 驗收。請勿輸入真實個資或健康資料。",
  "排程共用同一份資料與元件，各頁的新增按鈕只列出自己管理的類型。儲存後留在原頁，資料只儲存一次。",
  "完成回報直接呈現在照護紀錄，不另存重複日誌。尚未回報不代表未執行；用藥僅依原醫囑人工輸入，不推測藥名與劑量。App 內提醒只在安排頁開啟時顯示，沒有背景推播、簡訊或 Email。",
  "前往管理頁回報完成、未執行或稍後回報。排定時間、實際執行時間與系統回報時間分開顯示。實際時間輸入目前僅在合成預覽驗證；不會寫入遠端帳號。",
  "建立照護對象採兩步驟：姓名、選填生日／關係；下一步補充藥物過敏確認、照護注意事項及選填健康／聯絡資料。",
  "每日照護紀錄、原文照護提醒、資料管理、封存／還原與大字模式可在互動預覽測試。",
  "安排規則的修改、暫停／恢復從明日起生效，保留歷史規則、回報快照與更正版本。管理者及仍具有效指派的照顧者可建立；管理者或原建立者可編輯。正式 API 與增量 Migration 已通過隔離測試，尚未套用正式資料庫；歷史版本完整操作介面、私人照片、Timeline 與公開加入碼仍未完成。",
  "看診入口僅顯示測試定位說明，不提供錄音、AI 分析或醫療文件上傳。此處不能評估正式 AI 功能。",
  "本頁不提供原始碼下載，不會自動同步本機程式；有新修改時需要重新打包並更新此獨立預覽。",
];
const title = "安心陪診｜開發預覽・Classic 閱讀頁";
// Keep the no-JavaScript reader on the same semantic color system as the actual UI.
const theme = (await readFile(path.join(root,"app/globals.css"),"utf8")).match(/:root\s*\{([^}]+)\}/)?.[1];
if (!theme) throw new Error("Missing shared Healthcare theme");
await copyFile(path.join(destination, "tests/preview.html"), path.join(destination, "index.html"));
await writeFile(path.join(destination, "review.html"), `<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow,noarchive"><title>${title}</title><style>
:root{${theme}font-family:system-ui,-apple-system,sans-serif;color:var(--ink);background:var(--cream)}*{box-sizing:border-box}body{margin:0;font-size:18px;line-height:1.75}header,main{max-width:1100px;margin:auto;padding:28px 24px}header{background:var(--green-soft);border-radius:0 0 20px 20px}h1{font-size:clamp(1.6rem,4vw,2.4rem);line-height:1.4}h2{font-size:1.3rem}a{color:var(--green);overflow-wrap:anywhere}a.button{display:inline-block;padding:12px 20px;border-radius:var(--radius-control);background:var(--green);color:white;text-decoration:none;font-weight:700;min-height:48px}a:focus-visible{outline:3px solid var(--focus);outline-offset:4px;box-shadow:0 0 0 3px var(--paper)}section{background:var(--paper);padding:24px;border:1px solid var(--line);border-radius:var(--radius-card);box-shadow:var(--shadow-soft);margin-bottom:22px}small,figcaption{color:var(--muted)}li{margin:.6em 0}img{display:block;max-width:100%;height:auto;border-radius:16px;border:1px solid var(--line)}figure{margin:0 0 24px}code{overflow-wrap:anywhere}.notice{color:var(--orange-ink);font-weight:700}.meta{font-size:.9em}table{width:100%;border-collapse:collapse}td,th{text-align:left;padding:12px 6px;border-bottom:1px solid var(--line)} @media(max-width:600px){body{font-size:17px}header,main{padding:20px 16px}section{padding:20px}}
</style></head><body><header><p class="notice">合成資料開發預覽 · 非正式站 · 請勿輸入真實個資</p><h1>${title}</h1><p>這個頁面不需要 JavaScript，供 Classic／網頁閱讀工具查看功能說明與圖片。若你的 ChatGPT 有網頁瀏覽能力，可請它讀取本頁；不保證所有帳號或模式都能直接操作互動介面。</p><a class="button" href="/tests/preview.html">開啟互動測試介面</a><p class="meta">打包時間（台灣）：${escape(new Intl.DateTimeFormat("zh-TW", { timeZone: "Asia/Taipei", dateStyle: "long", timeStyle: "short" }).format(buildTime))}<br>開發分支：${escape(branch)} · 基底提交：${escape(baseCommit)} · 本機內容指紋：${fingerprint}<br>包含尚未提交的開發修改；不代表已推送 GitHub 或更新正式站。</p></header><main><section><h2>目前可審查的功能與限制</h2><ul>${notes.map(note => `<li>${escape(note)}</li>`).join("")}</ul></section><section><h2>首頁示範內容</h2><p>照護對象：${escape(data.elderly_profiles[0].name)}（虛構）</p><h3>今日照護安排</h3><table><thead><tr><th>時間</th><th>安排</th><th>示範狀態</th></tr></thead><tbody>${data.care_arrangements.map((row, i) => `<tr><td>${escape(row.scheduled_time || "未指定時間")}</td><td>${escape(row.title)}</td><td>${i === 0 ? "已回報完成" : row.requires_confirmation ? "尚未回報" : "提醒即可，不需回報"}</td></tr>`).join("")}</tbody></table><h3>照護提醒（原文示範）</h3><p>${escape(data.elderly_profiles[0].care_notes).replaceAll("\n", "<br>")}</p><h3>每日照護紀錄（示範）</h3><p>${escape(data.care_daily_records[0].notes)}</p></section>${screenshot ? `<section><h2>實際測試介面截圖</h2>${screenshot}</section>` : ""}<section><h2>給 Classic 的審查方向</h2><p>請先讀取這個頁面的限制，再檢查圖片／互動頁：操作流程是否容易理解、繁體中文是否清楚、資訊層級是否合理、大字模式與窄版排版是否可用。請區分已實作、模擬測試與尚待完成的功能，不要把合成資料當成真實患者狀況，也不要把畫面當成後端安全已驗收的證據。</p><p>需要原始碼時，請使用另外提供的去敏附件；本預覽沒有公開原始碼檔案。</p></section></main></body></html>`);
await writeFile(path.join(destination, "_headers"), `/*
  Cache-Control: no-store
  Netlify-CDN-Cache-Control: no-store
  X-Robots-Tag: noindex, noarchive
  X-Content-Type-Options: nosniff
  Referrer-Policy: no-referrer
  Permissions-Policy: microphone=(), camera=(), geolocation=()
  Content-Security-Policy: default-src 'self'; connect-src 'self'; worker-src 'self'; manifest-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; font-src 'self'; object-src 'none'; base-uri 'self'; form-action 'none'; frame-ancestors 'none'

/manifest.webmanifest
  Content-Type: application/manifest+json

/sw.js
  Content-Type: application/javascript
  Service-Worker-Allowed: /
`);
await writeFile(path.join(destination, "robots.txt"), "User-agent: GPTBot\nDisallow: /\n\nUser-agent: *\nAllow: /\n");
// Only the existing preview aliases are routed. Never proxy APIs or rewrite missing
// worker/manifest/assets to HTML; an unknown resource must remain a real 404.
await writeFile(path.join(destination, "_redirects"), "/tests/preview /index.html 200\n/tests/preview/ /index.html 200\n");
await writeFile(path.join(destination, "netlify.toml"), '[build]\n  publish = "."\n# Independent static review only. No repository link, functions, secrets or production config.\n');
await writeFile(path.join(destination, "review-info.txt"), `ANXIN CARE: SYNTHETIC REVIEW ONLY\nBuilt: ${buildTime.toISOString()}\nBranch: ${branch}\nBase commit: ${baseCommit}\nWorking source fingerprint: ${fingerprint}\nProduction data: EXCLUDED\nFunctions and API services: EXCLUDED\nSource maps and original source files: EXCLUDED\nLocal editing: not auto-synchronized\n`);
async function verify(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const file = path.join(dir, entry.name);
    if (entry.isSymbolicLink()) throw new Error("Review output must not contain symlinks");
    if (entry.isDirectory()) { await verify(file); continue; }
    if (/\.(?:tsx?|map|sql|env)$/.test(entry.name) || entry.name.startsWith(".env")) throw new Error(`Unexpected source or environment file: ${entry.name}`);
    if (/\.(html|css|js|txt|toml)$/.test(entry.name)) {
      const content = await readFile(file, "utf8");
      if (/sk-(?:proj-)?[A-Za-z0-9_-]{24,}|gh[pousr]_[A-Za-z0-9_]{24,}|sb_(?:secret|publishable)_[A-Za-z0-9_-]+|https:\/\/[a-z0-9-]+\.supabase\.co|-----BEGIN [^\n]*PRIVATE KEY-----/.test(content)) throw new Error(`Connection identifier or potential secret found in ${entry.name}`);
    }
  }
}
await verify(destination);
const archive = path.join(root, "artifacts/netlify-review", `anxin-review-${fingerprint}-${buildTime.getTime()}.zip`);
await mkdir(path.dirname(archive), { recursive: true });
execFileSync("/usr/bin/zip", ["-q", "-r", archive, "."], { cwd: destination });
console.log(JSON.stringify({ destination, archive, fingerprint, safety: "no production entry, functions, environment or original source files" }, null, 2));
