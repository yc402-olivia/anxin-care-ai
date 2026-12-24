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
test("mobile More selection covers its real subpages and home search remains a real action",async()=>{
  const [workspace,nav]=await Promise.all(["app/care/CareWorkspace.tsx","app/care/AppDesign.tsx"].map(read));
  assert.match(workspace,/navCurrent=tab==="voice"\|\|tab==="assistant"\?"assistant":tab==="home"\|\|tab==="records"\|\|tab==="reminders"\?tab:"settings"/);
  assert.match(workspace,/tab==="home"\?<button[^>]+aria-label="搜尋紀錄、用藥或行程"[^>]+onClick=\{\(\)=>setSearchOpen\(true\)\}/);
  assert.match(nav,/aria-haspopup=\{item.id==="settings"&&!desktop\?"dialog":undefined\}/);
  assert.match(workspace,/canManage&&<button type="button" onClick=\{\(\)=>navigate\("members"\)\}/);
});
