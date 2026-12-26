import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
const read=name=>readFile(new URL(`../${name}`,import.meta.url),"utf8");
test("care spaces, home and settings display names and roles without photo or initial avatars",async()=>{
  for(const file of ["app/care/AppDesign.tsx","app/care/CareSpaceSelection.tsx","app/care/SpaceSettingsPage.tsx"]){
    const source=await read(file);
    assert.doesNotMatch(source,/ProfileAvatar|anx-avatar|referencePortraits|backgroundImage|slice\(0, ?1\)/,file);
    assert.match(source,file.endsWith("AppDesign.tsx")?/value=\{item\.id\}>\{item\.name\}/:file.endsWith("CareSpaceSelection.tsx")?/item\.name/:/profile\.name/,file);
  }
  const selection=await read("app/care/CareSpaceSelection.tsx");
  assert.match(selection,/<RoleBadge/);assert.match(selection,/onEnter\(profile\)/);
});
test("account controls remain operable without a person pictogram or letter avatar",async()=>{
  const workspace=await read("app/care/CareWorkspace.tsx"),legacy=await read("app/CareCompanion.tsx");
  assert.doesNotMatch(workspace,/<AppIcon name="profile"/);
  assert.match(workspace,/id="anx-account-settings"[\s\S]*\{t.account\}[\s\S]*\{controls\}/);
  assert.doesNotMatch(legacy,/className="(?:account|doctor)-avatar"/);
  assert.match(legacy,/className="account-name">\{viewerName\}/);
  // Medical documents are not avatars and must remain visible.
  assert.match(legacy,/<img src=\{document.preview\}/);
});
