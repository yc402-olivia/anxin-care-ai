import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { careCopy } from "../app/care/copy.ts";

test("care navigation is age-inclusive in every language", () => {
  for (const copy of Object.values(careCopy)) {
    assert.equal(copy.profiles, "照護對象");
    assert.equal(copy.mobileProfiles, "照護對象");
    assert.equal(copy.addProfile, "新增照護對象");
    assert.doesNotMatch(Object.values(copy).join("\n"), /長者|長輩/);
    assert.equal("intro" in copy, false);
    assert.equal("noProfilesText" in copy, false);
  }
});

test("profile UI removes requested descriptions without renaming backend fields", async () => {
  const files = ["CareWorkspace.tsx", "ElderCreationWizard.tsx", "ProfileManagement.tsx", "CareInfoFields.tsx", "creation.ts"];
  const source = (await Promise.all(files.map(name => readFile(new URL(`../app/care/${name}`, import.meta.url), "utf8")))).join("\n");
  assert.doesNotMatch(source, /長者|長輩|t\.noProfilesText|t\.intro/);
  assert.match(source, /from\("elderly_profiles"\)/);
  assert.match(source, /elderly_profile_id/);
  // Overview and space selection own their respective titles; management keeps guidance.
  assert.match(source, /tab !== "home" && tab !== "spaces" && <div className="care-page-heading"/);
  assert.match(source, /tab === "spaces" && !addingSpace && <CareSpaceHeader/);
  assert.doesNotMatch(source, /只需要填寫姓名或暱稱|把家人的重要資訊放在一起/);
});
