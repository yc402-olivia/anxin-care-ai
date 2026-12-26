// Local UI fixture only. This file is not an application entry point or a production login bypass.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import type { SupabaseClient } from "@supabase/supabase-js";
import { CareWorkspace } from "../app/care/CareWorkspace";
import { emptyProfile } from "../app/care/profiles";
import { arrangementOccursOn, type CareArrangement } from "../app/care/arrangements";
import { reviewFixture } from "./review-fixture";
import { clearPreviewPhotos } from "../app/care/SpacePortrait";
import { CareLoginScreen } from "../app/care/CareLoginScreen";
import "@fontsource-variable/inter";
import "../app/globals.css";
import { PwaSupport } from "../app/pwa/PwaSupport";
import { AppearanceProvider } from "../app/care/Appearance";
import { demoSpaces } from "../app/care/designModel";
import { part2DemoService } from "./part2-demo-service";

// Synthetic UI data only; allow browser-refresh verification without a production connection.
const nativePreview = import.meta.env.MODE === "native-preview";
const publicReview = import.meta.env.MODE === "review" || nativePreview;
// Keep the earlier review's browser data intact in its original namespace.
const storageKey = nativePreview ? "anxin-native-synthetic-v1" : publicReview ? "anxin-app-design-review-v2" : "anxin-care-synthetic-ui-fixture-v2";
const stores: Record<string, Record<string, unknown>[]> = { elderly_profiles: [], care_team_members: [], care_daily_records: [], care_arrangements: [], care_arrangement_reports: [], care_arrangement_report_revisions: [], care_health_measurements: [], care_space_members: [], care_record_history: [], care_demo_seeded: [] };
if (publicReview) Object.assign(stores, reviewFixture());
try {
  const saved = JSON.parse(localStorage.getItem(storageKey) || "{}");
  for (const table of Object.keys(stores)) if (Array.isArray(saved[table])) stores[table] = saved[table];
} catch { /* Invalid test data can be cleared with the preview-only reset button. */ }
let failWrites = false;
let failScheduleReads = false;
const fixtureUser = "00000000-0000-0000-0000-000000000001";
const demoService = part2DemoService(stores,fixtureUser,()=>localStorage.setItem(storageKey,JSON.stringify(stores)),()=>failWrites,()=>failScheduleReads);
const fixture = {
  from(table: string) {
    let operation = "select";
    let payload: Record<string, unknown> = {};
    const filters: Record<string, unknown> = {};
    const inFilters: Record<string, string[]> = {};
    let scheduledDay = "";
    const ordering: { field: string; ascending: boolean }[] = [];
    let start = 0, end = Infinity;
    const query = {
      select() { return query; },
      eq(field: string, value: unknown) { filters[field] = value; return query; },
      in(field: string, values: string[]) { inFilters[field] = values; return query; },
      lte(field: string, value: string) { if (field === "effective_from") scheduledDay = value; return query; },
      or() { return query; }, // The fixture applies occurrence rules below; SQL tests verify real constraints independently.
      order(field: string, options = { ascending: true }) { ordering.push({ field, ascending: options.ascending }); return query; },
      limit(count: number) { end = count - 1; return query; },
      range(from: number, to: number) { start = from; end = to; return query; },
      insert(input: Record<string, unknown>) { operation = "insert"; payload = input; return query; },
      update(input: Record<string, unknown>) { operation = "update"; payload = input; return query; },
      single() { return Promise.resolve(execute(true)); },
      maybeSingle() { return Promise.resolve(execute(true)); },
      then(resolve: (result: unknown) => void) { return Promise.resolve(execute(false)).then(resolve); },
    };
    function execute(single: boolean) {
      if (table === "care_visits") return { data: [], error: null };
      if (operation !== "select" && failWrites) return { data: null, error: { code: "TEST_FAILURE" } };
      const records = stores[table];
      if (!records) return { data: null, error: { code: "PGRST205" } };
      const now = new Date().toISOString();
      if (operation === "insert") {
        if (payload.id && records.some(row => row.id === payload.id)) return { data: null, error: { code: "23505" } };
        if (table === "care_arrangement_reports" && records.some(row => row.arrangement_id === payload.arrangement_id && row.scheduled_date === payload.scheduled_date)) return { data: null, error: { code: "23505" } };
        const defaults = table === "elderly_profiles" ? { ...emptyProfile, chronic_conditions: [], allergy_status: "unknown", mobility_status: null, emergency_relationship: "", completion_dismissed: false, primary_caregiver_member_id: null, creator_relationship: null, medication_allergy_status: "unknown", medication_allergies: [], medication_allergy_confirmed: false, archived_at: null } : {};
        const arrangement = stores.care_arrangements.find(row => row.id === payload.arrangement_id);
        const extra = table === "care_arrangements" ? { is_active: true } : table === "care_arrangement_reports" ? { version: 1, reported_by: fixtureUser, reported_at: now, arrangement_snapshot: structuredClone(arrangement), actual_time: null } : {};
        const profile = { ...defaults, ...payload, ...extra, id: payload.id || crypto.randomUUID(), user_id: fixtureUser, created_at: now, updated_at: now };
        records.push(profile);
        localStorage.setItem(storageKey, JSON.stringify(stores));
        return { data: structuredClone(profile), error: null };
      }
      const matches = records.filter(p => Object.entries(filters).every(([key, value]) => p[key] === value)
        && Object.entries(inFilters).every(([key, values]) => values.includes(String(p[key])))
        && (!scheduledDay || arrangementOccursOn(p as CareArrangement, scheduledDay)));
      if (operation === "update") matches.forEach(p => Object.assign(p, payload, { updated_at: now, ...(table === "care_arrangement_reports" ? { version: Number(p.version) + 1 } : {}) }));
      if (operation === "update") localStorage.setItem(storageKey, JSON.stringify(stores));
      const ordered = matches.sort((a, b) => {
        for (const { field, ascending } of ordering) {
          const compare = a[field] === null ? (b[field] === null ? 0 : 1) : b[field] === null ? -1 : String(a[field]).localeCompare(String(b[field]));
          if (compare) return ascending ? compare : -compare;
        }
        return 0;
      }).slice(start, end + 1);
      return { data: structuredClone(single ? ordered[0] : ordered), error: null };
    }
    return query;
  },
} as unknown as SupabaseClient;

function Preview() {
  const [locale, setLocale] = useState<"zh" | "nan" | "hak">("zh");
  const [largeText, setLargeText] = useState(false);
  const [fail, setFail] = useState(false);
  const [failReads, setFailReads] = useState(false);
  const [hasEnteredPreview, setHasEnteredPreview] = useState(() =>
    new URLSearchParams(location.search).get("demo") === "login" ? false :
    localStorage.getItem(storageKey + "-entered") === "1" || publicReview && location.hostname === "127.0.0.1" && new URLSearchParams(location.search).get("demo") === "spaces"
  );
  const loginBrandTop=useRef<number | undefined>(undefined);
  const [loginFade,setLoginFade]=useState<"out"|"in"|null>(null);
  useLayoutEffect(()=>{
    if (loginFade!=="in" || loginBrandTop.current===undefined) return;
    const brand=document.querySelector('[data-screen="spaces"] .entry-brand');
    if (!brand || !brand.animate) return;
    const offset=loginBrandTop.current-brand.getBoundingClientRect().top;
    brand.animate([{transform:`translateY(${offset}px)`},{transform:"translateY(0)"}],
      {duration:380,easing:"cubic-bezier(.4,0,.2,1)"});
  },[loginFade]);
  useEffect(()=>{
    if (!loginFade) return;
    const finish=()=>{
      if (loginFade==="out") {
        loginBrandTop.current=document.querySelector(".mist-login .entry-brand")?.getBoundingClientRect().top;
        setHasEnteredPreview(true);
        setLoginFade("in");
      } else setLoginFade(null);
    };
    const onEnd=(event:AnimationEvent)=>{
      const target=event.target;
      if (target instanceof Element && event.animationName==="space-"+loginFade &&
          target.matches(loginFade==="out"?".entry-content":".anx-workspaces-heading")) finish();
    };
    document.addEventListener("animationend",onEnd);
    const timer=window.setTimeout(finish,800);
    return ()=>{
      document.removeEventListener("animationend",onEnd);
      window.clearTimeout(timer);
    };
  },[loginFade]);
  function enterPreview() {
    localStorage.setItem(storageKey + "-entered","1");
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) setHasEnteredPreview(true);
    else setLoginFade("out");
  }
  return <>
    <PwaSupport nativePreview={nativePreview}/>
    <div className="anx-preview-chrome" data-login-fade={loginFade}><p className="care-preview-banner"><span className="anx-preview-demo" aria-hidden="true">DEMO</span>{nativePreview ? "手機 App 測試版 · 僅使用合成資料，無真實登入或雲端連線。請勿輸入真實個資。" : publicReview ? "開發預覽 · 全部為合成資料，不連正式資料庫或 AI。請勿輸入真實個資。" : "本機介面驗收 · 使用測試資料，未連接正式帳號"}{publicReview && !nativePreview && <> <a href="/review.html">Classic 圖文說明頁</a></>}</p>
    <details className="anx-preview-tools" style={hasEnteredPreview?undefined:{visibility:"hidden"}}><summary>預覽測試工具</summary>
    <label><input type="checkbox" checked={fail} onChange={e => { failWrites = e.target.checked; setFail(e.target.checked); }} /> 測試：模擬儲存失敗</label>
    <label><input type="checkbox" checked={failReads} onChange={e => { failScheduleReads = e.target.checked; setFailReads(e.target.checked); }} /> 測試：模擬照護安排讀取失敗</label>
    <button type="button" className="care-text-button" onClick={() => { clearPreviewPhotos(fixtureUser); localStorage.removeItem(storageKey + "-entered"); localStorage.removeItem(storageKey); window.location.reload(); }}>{nativePreview ? "重設此裝置的合成測試資料" : publicReview ? "重設合成示範資料（僅此瀏覽器）" : "清除本機測試資料"}</button>
    </details></div>
    {!hasEnteredPreview ? <CareLoginScreen preview enter={enterPreview}/> : <>
    <CareWorkspace supabase={fixture} userId={fixtureUser} appService={demoService} nativePreview={nativePreview} demoSpaces={publicReview ? demoSpaces(fixtureUser) : []} email="本機測試帳號" locale={locale} largeText={largeText} busy={false} controls={
      <div className="accessibility-tools"><label className="language-select"><span>語言</span><select aria-label="選擇語言" value={locale} onChange={e => setLocale(e.target.value as typeof locale)}><option value="zh">華語</option><option value="nan">台語</option><option value="hak">客語</option></select></label><button type="button" className="size-button" aria-pressed={largeText} onClick={() => setLargeText(v => !v)}>大字</button><button type="button" className="care-text-button" onClick={() => { failWrites = false; failScheduleReads = false; setFail(false); setFailReads(false); localStorage.removeItem(storageKey + "-entered"); setHasEnteredPreview(false); }}>返回登入預覽</button></div>
    }><section id="prepare" className="care-card"><h2>看診前 · 測試定位</h2>{publicReview && <p>此獨立預覽不包含正式看診助手的操作功能。</p>}</section><section id="visit" className="care-card"><h2>看診中 · 測試定位</h2>{publicReview && <p>錄音與 AI 摘要沒有啟用，不會要求麥克風權限或傳送音訊。</p>}</section><section id="documents" className="care-card"><h2>看診資料 · 測試定位</h2>{publicReview && <p>不提供醫療文件上傳，不會連接正式 Storage 或辨識服務。</p>}</section></CareWorkspace>
    </>}
  </>;
}

createRoot(document.getElementById("root")!).render(<AppearanceProvider><Preview /></AppearanceProvider>);
