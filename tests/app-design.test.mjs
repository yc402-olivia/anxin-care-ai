import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { demoSpaces, presentationRole } from "../app/care/designModel.ts";
import { reviewFixture } from "./review-fixture.ts";
const css = await readFile(new URL("../app/care/app-design.css", import.meta.url), "utf8");
function luminance(hex) {
  const a = hex.slice(1).match(/../g).map(x => parseInt(x, 16) / 255).map(x => x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4);
  return a[0] * .2126 + a[1] * .7152 + a[2] * .0722;
}
function contrast(a,b) { const x = luminance(a), y = luminance(b); return (Math.max(x,y)+.05)/(Math.min(x,y)+.05); }
test("new design tokens remain scoped and use accessible interactive text colors", () => {
  assert.match(css, /\.anx-app \{/);
  assert.match(css,/--anx-primary:var\(--green\)/);
  for (const [text,bg] of [["#14212e","#ffffff"],["#526174","#f6f8fa"],["#176b87","#e6f1f6"],["#126346","#ebf7f1"],["#b91c1c","#fdf1f1"],["#ffffff","#176b87"]]) assert.ok(contrast(text,bg)>=4.5,`${text} on ${bg}`);
  assert.match(css, /env\(safe-area-inset-bottom\)/);
  assert.match(css, /prefers-reduced-motion/);
});
test("roles are scoped to membership in each demo space, never global or an authorization bypass", () => {
  const user = "user-a", spaces = demoSpaces(user);
  assert.deepEqual(spaces.map(s => s.membership.role), ["administrator","caregiver","administrator"]);
  assert.equal(presentationRole(spaces[0].spaceId,user,user,spaces[0]),"administrator");
  assert.equal(presentationRole(spaces[1].spaceId,user,user,spaces[1]),"caregiver");
  assert.equal(presentationRole(spaces[1].spaceId,"outsider",user,spaces[1]),null);
  assert.equal(presentationRole(spaces[1].spaceId,null,user,spaces[1]),null);
  assert.equal(presentationRole("foreign",user,"other",spaces[0]),null);
  assert.equal(presentationRole("owned",user,user),null);
  assert.equal(presentationRole(spaces[0].spaceId,user,"other",spaces[0]),null);
  const seed = reviewFixture();
  assert.deepEqual(seed.elderly_profiles.map(p => p.id),demoSpaces(seed.elderly_profiles[0].user_id).map(s => s.spaceId));
});
test("demo values are opt-in; real profiles receive no synthetic health measurements", async () => {
  const overview = await readFile(new URL("../app/care/AppDesign.tsx",import.meta.url),"utf8");
  const workspace = await readFile(new URL("../app/care/CareWorkspace.tsx",import.meta.url),"utf8");
  const preview = await readFile(new URL("./preview.tsx",import.meta.url),"utf8");
  assert.match(overview,/anx-sr-only">示範資料，非真實健康紀錄/);
  const careOverview = await readFile(new URL("../app/care/CareOverview.tsx",import.meta.url),"utf8");
  const schedule = await readFile(new URL("../app/care/CareSchedulePage.tsx",import.meta.url),"utf8");
  assert.match(careOverview,/status==="ready"\?latestMeasurement/);
  assert.doesNotMatch(overview,/value=\{demo \?/);
  assert.match(overview,/\{todayTasks\}/);
  assert.match(schedule,/anx-dashboard-stats[\s\S]*anx-dashboard-grid/);
  assert.doesNotMatch(careOverview,/尚無 AI 照護摘要|健康穩定|onManage|onAssistant/);
  assert.doesNotMatch(overview,/demo\.statuses|已用藥（上午）/);
  assert.match(workspace,/demoSpaces = \[\]/);
  assert.match(preview,/publicReview \? demoSpaces\(fixtureUser\) : \[\]/);
  assert.match(preview,/anxin-app-design-review-v2/);
  assert.match(workspace,/尚未接通/); // Notifications remain explicitly unavailable; joining now uses verified invitations.
  assert.match(overview,/<select[^>]+aria-label="照護對象"/);
  assert.doesNotMatch(overview,/setRole|localStorage|fetch\(/);
});
