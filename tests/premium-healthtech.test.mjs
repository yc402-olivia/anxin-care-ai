import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read=path=>readFile(new URL(`../${path}`,import.meta.url),"utf8");
const css=await read("app/care/premium-healthtech.css");
function luminance(hex){
  const rgb=hex.slice(1).match(/../g).map(v=>parseInt(v,16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);
  return rgb[0]*.2126+rgb[1]*.7152+rgb[2]*.0722;
}
function contrast(a,b){const [light,dark]=[luminance(a),luminance(b)].sort((x,y)=>y-x);return (light+.05)/(dark+.05);}
test("new semantic text palettes have AA contrast in both appearances",()=>{
  for(const selector of [':root:not([data-theme="dark"])',':root[data-theme="dark"]']){
    const block=css.split(selector+" {")[1].split("}")[0];
    const tokens=Object.fromEntries([...block.matchAll(/--([\w-]+):\s*(#[\da-f]{6})/gi)].map(m=>[m[1],m[2]]));
    for(const [fg,bg] of [
      ["primary-text","primary-surface"],["secondary-text","app-background"],["muted-text","primary-surface"],
      ["action-text","action-fill"],["blue-text","blue-surface"],["violet-text","violet-surface"],
      ["mint-text","mint-surface"],["peach-text","peach-surface"],["rose-text","rose-surface"],
      ["priority-text","priority-surface"],["priority-muted","priority-inset"],
      ["nav-text","nav-surface"],["nav-active-text","nav-active"],
    ]) assert.ok(contrast(tokens[fg],tokens[bg])>=4.5,`${selector}: ${fg} on ${bg}`);
  }
});
test("priority card links to actual pending schedule, with no fabricated health score",async()=>{
  const [schedule,panels]=await Promise.all([read("app/care/CareSchedulePage.tsx"),read("app/care/DashboardPanels.tsx")]);
  assert.match(schedule,/const next=ready\?pending\[0\]:undefined/);
  assert.match(schedule,/nextHref=\{next\?careHref\(\{view:scheduleOwner\(next.rule.schedule_type\),space:profile,date:next.day,item:next.schedule_id\}\)/);
  assert.match(panels,/total=pending\+completed\+notDone/);
  assert.match(panels,/readable&&total>0\?completed\/total:0/);
  assert.match(panels,/readable&&next&&nextHref\?<a/);
  assert.match(css,/env\(safe-area-inset-bottom\)/);
  assert.match(css,/@container \(min-width:750px\)/);
  assert.match(css,/prefers-reduced-motion/);
});
test("inner-page schedule totals use the same scoped occurrences and reports, only after loading",async()=>{
  const [schedule,inner]=await Promise.all([read("app/care/CareSchedulePage.tsx"),read("app/care/premium-workspaces.css")]);
  assert.match(schedule,/const daySummary=summarizeCareDay\(allowed,reports,day\)/);
  assert.match(schedule,/state==="ready"&&mode!=="calendar"&&<dl className="anx-day-summary"/);
  assert.match(schedule,/<dd>\{allowed.length\}/);
  assert.match(schedule,/<dd>\{daySummary.pending.length\}/);
  assert.match(schedule,/<dd>\{daySummary.completed\}/);
  assert.match(schedule,/className="care-text-button anx-report-action" onClick=\{\(\)=>openReport\(item\)\}/);
  assert.match(inner,/\.anx-schedule-entry:has\(.+\) \.anx-record-actions \.anx-report-action/);
});
test("inner pages share the overview tokens and preserve actual category, metric, and member actions",async()=>{
  const [inner,globals,records,health,members]=await Promise.all(["app/care/premium-workspaces.css","app/globals.css","app/care/CareRecordsPage.tsx","app/care/HealthDataPage.tsx","app/care/SpaceSettingsPage.tsx"].map(read));
  assert.match(globals,/@import "\.\/care\/premium-healthtech.css";\s*@import "\.\/care\/premium-workspaces.css";/);
  assert.match(records,/data-category=\{key\} type="button" key=\{key\} onClick=\{\(\)=>selection\(day,key\)\}/);
  assert.match(health,/data-metric=\{key\} aria-pressed=\{metric===key\}/);
  assert.match(members,/className="anx-role" data-role=\{row.role\}/);
  assert.match(inner,/var\(--priority-surface\)/);
  assert.match(inner,/@container \(min-width:700px\)/);
  assert.match(inner,/@media \(max-width:360px\)/);
});
