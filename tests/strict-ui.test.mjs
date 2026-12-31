import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { ownedScheduleTypes, mayManageSchedule, scheduleOwner, reportOwner } from "../app/care/careOwnership.ts";
import { careHref, readCareRoute } from "../app/care/careRoute.ts";

test("each schedule kind has exactly one editing owner and overview never owns a write",()=>{
  const groups={reminders:["rehabilitation","measurement","daily_care"],medication:["medication"],calendar:["appointment","family_activity","other"]};
  for (const [owner,kinds] of Object.entries(groups)){
    assert.deepEqual(ownedScheduleTypes(owner).sort(),[...kinds].sort());
    for(const kind of kinds){
      assert.equal(scheduleOwner(kind),owner);
      for(const candidate of ["home",...Object.keys(groups)])assert.equal(mayManageSchedule(candidate,kind),candidate===owner);
    }
  }
  assert.equal(reportOwner({category:"general",schedule_type:"family_activity"}),"calendar");
  assert.equal(reportOwner({category:"medication"}),"medication");
});
test("local links round trip exact dates, scopes, items and metric without touching auth fragment",()=>{
  const linked={view:"calendar",space:"profile-1",date:"2026-12-03",item:"visit-learner"};
  assert.deepEqual(Object.fromEntries(Object.entries(readCareRoute(careHref(linked))).filter(([,v])=>v!==undefined)),linked);
  assert.equal(readCareRoute("#/health?space=profile-1&type=blood-pressure").metric,"blood_pressure");
  assert.equal(readCareRoute("#/care-plan?space=profile-1&filter=pending").filter,"pending");
  assert.equal(readCareRoute("#/calendar?date=2026-02-31").date,undefined);
  assert.equal(readCareRoute("#/calendar?space=bad%2Fid").space,undefined);
  assert.equal(readCareRoute("#access_token=example&type=magiclink"),null);
});
test("browser back to the root resolves to space selection, while calendar links preserve the range",()=>{
  assert.deepEqual(readCareRoute(""),{view:"spaces"});
  assert.deepEqual(readCareRoute("#"),{view:"spaces"});
  assert.equal(readCareRoute("#prepare"),null);
  const calendar={view:"calendar",space:"profile-1",date:"2026-12-03"};
  for(const range of ["day","week"]){
    const route=readCareRoute(careHref({...calendar,range}));
    assert.equal(route.range,range);
    assert.equal(route.date,calendar.date);
    assert.equal(route.space,calendar.space);
  }
  assert.equal(readCareRoute("#/calendar?range=invalid").range,undefined);
  assert.equal(readCareRoute("#/medications?range=week").range,undefined);
});
test("overview uses reference links; the same theme provider controls login, header and settings",async()=>{
  const read=path=>readFile(new URL(`../app/care/${path}`,import.meta.url),"utf8");
  const [page,panels,workspace,appearance,login,css]=await Promise.all(["CareSchedulePage.tsx","DashboardPanels.tsx","CareWorkspace.tsx","Appearance.tsx","CareLoginScreen.tsx","strict-ui.css"].map(read));
  const home=page.split(" if(home){")[1].split(' return <section className="anx-care-schedule"')[0];
  assert.doesNotMatch(home,/openReport\(|setEditor\(|saveReport\(|reportDialog/);
  assert.match(home,/careHref\(\{view:scheduleOwner/);
  assert.match(panels,/<a className=/);
  assert.match(workspace,/<ThemeToggle\/>/);
  assert.doesNotMatch(workspace,/aria-label="通知"/);
  const today=await read("FamilyDay.tsx");
  assert.match(today,/view:"reminders",space:profile,date:day/);
  assert.match(today,/setTarget\(next.key\)/);
  assert.match(appearance,/document.documentElement.dataset.theme=mode/);
  assert.match(login,/<ThemeToggle\/>/);
  assert.match(css,/\.anx-sidebar::after \{ content:none/);
});
test("schedule details are static on the owner page; only cross-page cards have a navigation overlay",async()=>{
  const page=await readFile(new URL("../app/care/CareSchedulePage.tsx",import.meta.url),"utf8");
  const li=page.match(/return <li className="anx-panel anx-schedule-entry"[^\n]+/)?.[0];
  assert.ok(li);
  assert.match(li,/\{!unified&&owner!==mode&&<a className="anx-entry-link"/);
  assert.match(li,/onClick=\{\(\)=>openReport\(item\)\}/);
  assert.match(li,/setEditor\(source\)/);
});
test("portrait buttons enter directly and the separate setup screen keeps both choices",async()=>{
  const read=path=>readFile(new URL(`../${path}`,import.meta.url),"utf8");
  const [selection,workspace,nav,preview,css]=await Promise.all(["app/care/CareSpaceSelection.tsx","app/care/CareWorkspace.tsx","app/care/DesktopNavigation.tsx","tests/preview.tsx","app/care/mist-spaces.css"].map(read));
  assert.doesNotMatch(selection,/type="radio"|space-enter|你要進入哪個照護空間/);
  assert.match(selection,/className="space-person" disabled=\{disabled\}[\s\S]*onClick=\{\(\)=>onEnter\(profile\)\}/);
  assert.match(workspace,/switchPage\(addingSpace\?"list":"options"\)/);
  assert.match(workspace,/spacePage==="care"\?"create":"options"/);
  assert.match(selection,/onClick=\{onJoin\}/);
  assert.match(selection,/onClick=\{onCreate\}/);
  assert.doesNotMatch(selection,/DemoLabel|img|anx-directory|選擇要查看的照護空間/);
  assert.match(selection,/contexts\[profile.id\]\?\.user_id===userId/);
  assert.doesNotMatch(preview,/care-preview-banner|開發預覽 · 全部為合成資料|僅供預覽/);
  assert.doesNotMatch(await read("app/care/CareLoginScreen.tsx"),/僅供預覽|首次使用可在下一步|mist-disclaimer|只協助整理與提醒/);
  assert.match(workspace,/inSpace\?<AppNavigation[^\n]+:<AccountNavigation/);
  assert.match(nav,/hasSpace\?desktopNavigation[^\n]+:accountNavigation/);
  assert.match(css,/\.space-person:is\(:hover,:focus-visible\):enabled \.space-portrait/);
  assert.match(css,/\[data-screen="spaces"\] > \.anx-sidebar \{ display:none/);
});
