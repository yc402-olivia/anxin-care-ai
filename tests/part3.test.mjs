import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { latestMeasurement, latestValue } from "../app/care/overviewModel.ts";
import { eligibleMeasurements, measurementSeries } from "../app/care/part2Model.ts";
const read=p=>readFile(new URL(`../${p}`,import.meta.url),"utf8");
const now=new Date("2026-11-12T12:00:00+08:00");
const row=(id,profile,time,value=72,metric="pulse")=>({id,elderly_profile_id:profile,measurement_type:metric,value:typeof value==="number"?{value}:value,unit:metric==="blood_pressure"?"mmHg":"bpm",measured_at:time,created_by:"me",created_at:time,updated_at:time});
test("home latest measurements are chronological, scoped, Taiwan-dated, immutable and never synthetic fallbacks",()=>{
  const rows=[row("a","mom","2026-11-11T10:00:00+08:00",70),row("b","mom","2026-11-12T09:00:00+08:00",75),row("c","dad","2026-11-12T11:00:00+08:00",90),row("d","mom","2026-11-13T09:00:00+08:00",99),row("old","mom","2026-10-01T09:00:00+08:00",88)];
  const original=structuredClone(rows);
  assert.equal(latestValue(latestMeasurement(rows,"mom","pulse",now)),"75");
  assert.equal(latestValue(latestMeasurement(rows,"dad","pulse",now)),"90");
  assert.equal(latestValue(latestMeasurement(rows,"other","pulse",now)),"—");
  assert.equal(latestValue(latestMeasurement(rows,"mom","weight",now)),"—");
  assert.deepEqual(rows,original);
  const boundary=row("boundary","mom","2026-11-05T16:00:00Z",66);
  assert.equal(latestMeasurement([boundary],"mom","pulse",now)?.id,"boundary");
  assert.equal(latestMeasurement([row("invalid","mom","not a time")],"mom","pulse",now),null);
});
test("home latest card and seven-day chart use the same rows after measurement creation",()=>{
  const rows=[row("1","mom","2026-11-11T10:00:00+08:00",{systolic:126,diastolic:78},"blood_pressure")];
  rows.push(row("2","mom","2026-11-12T10:00:00+08:00",{systolic:128,diastolic:76},"blood_pressure"));
  assert.equal(latestValue(latestMeasurement(rows,"mom","blood_pressure",now)),"128/76");
  const series=measurementSeries(rows,"blood_pressure","2026-11-12");
  assert.equal(series.points.at(-1).primary,128);assert.equal(series.points.at(-1).secondary,76);
  assert.equal(series.average,127);assert.equal(series.secondaryAverage,77);
});
test("health views exclude foreign, invalid and future data before showing a latest value or trend",()=>{
  const rows=[row("our","mom","2026-11-12T09:00:00+08:00"),row("foreign","dad","2026-11-12T10:00:00+08:00",110),row("future","mom","2026-11-12T13:00:00+08:00",110),row("bad","mom","invalid",110)];
  const visible=eligibleMeasurements(rows,"mom",now);
  assert.deepEqual(visible.map(r=>r.id),["our"]);
  assert.equal(measurementSeries(visible,"pulse","2026-11-12").average,72);
});
test("desktop and phone integrate shared services, charts and per-space authorization without a second backend",async()=>{
  const [workspace,overview,health,model,calendar,nav]=await Promise.all(["app/care/CareWorkspace.tsx","app/care/CareOverview.tsx","app/care/HealthDataPage.tsx","app/care/careSpaces.ts","app/care/CalendarPage.tsx","app/care/DesktopNavigation.tsx"].map(read));
  assert.match(overview,/service\.measurements\(profile.id,metric\)/);
  assert.match(overview,/latestMeasurement\(rows,profile.id,metric\)/);
  assert.match(overview,/import \{ MeasurementChart \} from "\.\/HealthDataPage"/);
  assert.match(health,/export function MeasurementChart/);
  assert.doesNotMatch(overview,/demo\.(bloodPressure|heartRate)|localStorage|fetch\(/);
  assert.match(workspace,/canManage=Boolean\(permission\?\.can_manage\)/);
  assert.match(workspace,/DesktopNavigation[^>]*canManage=\{canManage\}/);
  for(const label of ["總覽","照護紀錄","健康紀錄","照護計畫","用藥管理","家庭成員","設定"])assert.ok(nav.includes(label));
  assert.match(nav,/id:"calendar"/);
  assert.match(workspace,/tab === "medication" \|\| tab === "calendar"/);
  assert.match(workspace,/mode=\{tab\}/);
  assert.match(nav,/!item.admin\|\|canManage/);assert.match(model,/"calendar"/);
  assert.match(calendar,/scheduleOccurrences\(rows,date\)/);assert.doesNotMatch(calendar,/行事曆開發中/);
});
test("responsive layout retains phone navigation and uses a fixed desktop sidebar only at desktop sizes",async()=>{
  const css=await read("app/care/part3.css");
  const shell=await read("app/care/app-design.css");
  assert.match(css,/min-width:768px\) and \(max-width:1023px/);
  assert.match(css,/\.anx-bottom-navigation \{ display:grid; \}/);
  assert.match(shell,/@media \(min-width:1024px\)/);
  assert.match(shell,/--anx-sidebar-width:222px/);assert.match(shell,/position:fixed/);
  assert.match(shell,/\.anx-dashboard-grid \{ grid-template-columns:minmax\(0,1\.7fr\)/);
  assert.match(css,/data-text-size="large"/);
  assert.doesNotMatch(css,/overflow-x:\s*hidden/);
});
test("PWA install help is honest, safe and matches the shared app color system",async()=>{
  const manifest=JSON.parse(await read("public/manifest.webmanifest"));
  for(const file of ["tests/preview.html","index.html","app/layout.tsx","public/sw.js"])assert.ok((await read(file)).toLowerCase().includes(manifest.theme_color.toLowerCase()),file);
  const install=await read("app/pwa/InstallGuide.tsx");
  assert.match(install,/加入主畫面/);assert.match(install,/beforeinstallprompt/);assert.match(install,/display-mode: standalone/);
  assert.match(install,/HTTPS/);assert.match(install,/不離線保存照護資料/);
  assert.doesNotMatch(install,/localStorage|indexedDB|fetch\(|API_KEY|console\./);
});
