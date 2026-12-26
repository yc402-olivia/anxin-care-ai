import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { activeCareSpaces, resolveCareView, selectedCareSpace } from "../app/care/careSpaces.ts";

const owner = "owner";
const profiles = [
  { id: "first", name: "第一位測試對象", user_id: owner, archived_at: null },
  { id: "second", name: "第二位測試對象", user_id: owner, archived_at: null },
  { id: "archived", name: "已封存", user_id: owner, archived_at: "2026-01-01" },
  { id: "foreign", name: "其他帳號", user_id: "other", archived_at: null },
];
test("space chooser lists active profiles for the authenticated owner only", () => {
  assert.deepEqual(activeCareSpaces(profiles, owner).map(row => row.id), ["first", "second"]);
  assert.deepEqual(activeCareSpaces(profiles, null), []);
  assert.deepEqual(activeCareSpaces([], owner), []);
  assert.equal(selectedCareSpace(profiles, owner, "foreign"), undefined);
  assert.equal(selectedCareSpace(profiles, owner, "archived"), undefined);
});
test("login does not automatically enter the first or another profile", () => {
  assert.equal(selectedCareSpace(profiles, owner, ""), undefined);
  assert.equal(selectedCareSpace(profiles, owner, "missing"), undefined);
  assert.equal(resolveCareView("home", false), "spaces");
  assert.equal(resolveCareView("profile", false), "spaces");
  assert.equal(resolveCareView("spaces", true), "spaces");
  assert.equal(resolveCareView("settings", false), "settings");
  assert.equal(selectedCareSpace(profiles, owner, "second").id, "second");
  assert.equal(resolveCareView("home", true), "home");
  const archivedSelected = profiles.map(row => row.id === "second" ? { ...row, archived_at: "2026-11-03" } : row);
  assert.equal(selectedCareSpace(archivedSelected, owner, "second"), undefined);
});
test("preview isolates sample credentials and stores only an entry flag", async () => {
  const preview = await readFile(new URL("./preview.tsx", import.meta.url), "utf8");
  const form = await readFile(new URL("../app/care/CareLoginScreen.tsx", import.meta.url), "utf8");
  assert.match(preview, /<CareLoginScreen preview enter=\{enterPreview\}/);
  assert.match(preview, /localStorage.setItem\(storageKey \+ "-entered","1"\)/);
  assert.match(preview, /localStorage.removeItem\(storageKey \+ "-entered"\)/);
  assert.doesNotMatch(preview, /signInWithOtp|createClient\(|signInWithPassword/);
  assert.doesNotMatch(form, /localStorage|sessionStorage/);
  assert.match(form, /if \(preview\) return go\(name\)/);
  assert.match(form, /return props.enter\(\)/);
});
test("real login supports passwords, recovery and optional providers with session restoration", async () => {
  const client = await readFile(new URL("../app/CareCompanion.tsx", import.meta.url), "utf8");
  const form = await readFile(new URL("../app/care/CareLoginScreen.tsx", import.meta.url), "utf8");
  const workspace = await readFile(new URL("../app/care/CareWorkspace.tsx", import.meta.url), "utf8");
  assert.match(client, /!authSession && !isLocalDemo/);
  assert.match(client, /persistSession: true, autoRefreshToken: true/);
  assert.match(client, /PASSWORD_RECOVERY/);
  for (const method of ["signInWithPassword","signUp","signInWithOAuth","resetPasswordForEmail","updateUser","signInWithPasskey"])
    assert.ok(form.includes("client.auth."+method+"("));
  assert.match(form, /"current-password" : "new-password"/);
  assert.match(workspace, /useState<Tab>\("spaces"\)/);
  assert.doesNotMatch(workspace, /\|\| active\[0\]|loaded\.find\(p => !p.archived_at\)/);
  assert.match(workspace, /<CareSpaceSelection profiles=\{active\}/);
  assert.equal(resolveCareView("records", false), "spaces");
  assert.equal(resolveCareView("reminders", false), "spaces");
  assert.match(workspace, /onEnter=\{profile => \{ if \(!busy\) \{ setCompletionError\(""\); navigate\("home",profile.id\)/);
});
test("brand returns the entire workspace to the account home without logging out or changing data", async () => {
  const workspace = await readFile(new URL("../app/care/CareWorkspace.tsx", import.meta.url), "utf8");
  const handler = workspace.match(/const returnToMainPage = \(\) => \{([\s\S]*?)\n  \};/)?.[1];
  assert.ok(handler);
  assert.match(handler, /if \(busy\) return/);
  assert.match(handler, /setSelectedId\(""\)/);
  assert.match(handler, /setContext\(null\)/);
  assert.match(handler, /navigate\("spaces"\)/);
  assert.doesNotMatch(handler, /signOut|\.delete\(|localStorage|setProfiles/);
  const brands = workspace.match(/<button[^>]+className="anx-brand-button"[^>]*>/g);
  assert.equal(brands?.length, 2);
  for (const brand of brands) {
    assert.match(brand, /onClick=\{returnToMainPage\}/);
    assert.match(brand, /disabled=\{busy\}/);
    assert.match(brand, /aria-label="AnxinCare，返回主頁"/);
  }
});
