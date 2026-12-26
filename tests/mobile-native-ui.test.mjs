import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { keyboardOccludesViewport } from "../app/pwa/keyboardViewport.ts";

const read=path=>readFile(new URL("../"+path,import.meta.url),"utf8");
test("detect both overlay and resize-content mobile keyboards without misclassifying pinch zoom",()=>{
  assert.equal(keyboardOccludesViewport(true,1,844,540,844),true);
  assert.equal(keyboardOccludesViewport(true,1,540,540,844),true);
  assert.equal(keyboardOccludesViewport(true,1,844,800,844),false);
  assert.equal(keyboardOccludesViewport(false,1,540,540,844),false);
  assert.equal(keyboardOccludesViewport(true,2,844,422,844),false);
});
test("phone sheets retain a native modal, visible safe-area actions and intentional keyboard focus",async()=>{
  const [css,dialog,wizard,globals]=await Promise.all(["app/care/mobile-native-ui.css","app/care/components.tsx","app/care/ElderCreationWizard.tsx","app/globals.css"].map(read));
  assert.match(globals,/@import "\.\/care\/mobile-native-ui.css"/);
  assert.match(css,/@media \(max-width:700px\)/);
  assert.match(css,/\.care-dialog\[open\][\s\S]*?inset:auto 0 0/);
  assert.match(css,/\.care-dialog-body[\s\S]*?overflow-y:auto/);
  assert.match(css,/env\(safe-area-inset-bottom\)/);
  assert.match(css,/data-app-keyboard="open"[\s\S]*?--app-visible-height/);
  assert.match(dialog,/dialog\.showModal\(\)/);
  assert.match(dialog,/if \(phone\) dialog\.querySelector<HTMLElement>\("header button"\)\?\.focus/);
  assert.match(dialog,/observer\?\.disconnect\(\)/);
  assert.match(wizard,/closest\("\.care-dialog-body"\)\?\.scrollTo/);
});
test("mobile navigation groups calendar under arrangements and account actions under My and home search remains a real action",async()=>{
  const [workspace,nav]=await Promise.all(["app/care/CareWorkspace.tsx","app/care/AppDesign.tsx"].map(read));
  assert.deepEqual([...nav.matchAll(/id: "(\w+)", label: "([^"]+)"/g)].map(m=>m.slice(1)),[
    ["home","今日"],["records","紀錄"],["add","新增"],["reminders","安排"],["settings","我的"],
  ]);
  assert.ok(workspace.includes('navCurrent=tab==="home"||tab==="records"?tab:tab==="reminders"||tab==="calendar"?"reminders":"settings"'));
  for(const destination of ["members","health","medication"])assert.ok(workspace.includes('navigate("'+destination+'")'));
  assert.match(workspace,/inSpace&&<button[^>]+aria-label="搜尋紀錄、用藥或行程"[^>]+onClick=\{\(\)=>setSearchOpen\(true\)\}/);
  assert.ok(nav.includes('aria-haspopup={opensDialog ? "dialog" : undefined}'));
  assert.ok(nav.includes('aria-expanded={opensDialog ? openSheet === id : undefined}'));
  assert.match(workspace,/canManage&&<>[\s\S]*?<button type="button" onClick=\{\(\)=>navigate\("members"\)\}/);
});
test("quick add uses the selected space and existing editors without changing the route",async()=>{
  const [workspace,nav,sheet]=await Promise.all(["CareWorkspace","AppDesign","QuickAddSheet"].map(name=>read("app/care/"+name+".tsx")));
  assert.ok(nav.includes('id === "add" && !canAdd'));
  assert.match(workspace,/if\(next==="add"\)\{\s*if\(permission\?\.can_contribute\)setInfoDialog\("add"\);\s*return;/);
  assert.match(workspace,/infoDialog==="add" && inSpace && selected && permission\?\.can_contribute &&\s*<QuickAddSheet key=\{selected.id\} context=\{permission\} profile=\{selected.id\}/);
  assert.match(sheet,/<CareDialog /);
  assert.match(sheet,/hasInput.current\)setDiscard\("close"\)/);
  assert.match(sheet,/onClick=\{\(\)=>setDiscard\(null\)\}>繼續填寫/);
  assert.deepEqual([...sheet.split("const options")[0].matchAll(/\["\w+","([^"]+)"/g)].map(m=>m[1]),["飲食","用藥","睡眠","活動","健康","其他"]);
  assert.match(sheet,/<CareSchedulePage mode="medication"/);
  for(const editor of ["RecordEditor","MeasurementEntry"])assert.ok(sheet.includes("<"+editor+" "));
  assert.doesNotMatch(sheet,/navigate\(|writeCareRoute|window\.location|localStorage/);
});
