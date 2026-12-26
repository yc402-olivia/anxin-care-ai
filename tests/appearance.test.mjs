import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
const read=p=>readFile(new URL("../"+p,import.meta.url),"utf8");
test("appearance applies across app entry points and stores only a browser-local preference",async()=>{
  const source=await read("app/care/Appearance.tsx");
  assert.match(source,/dataset\.theme=mode/);
  assert.match(source,/localStorage\.getItem\(storageKey\)/);
  assert.match(source,/localStorage\.setItem\(storageKey,value\)/);
  assert.doesNotMatch(source,/supabase|fetch\(|userId|profileId/);
  for(const p of ["app/layout.tsx","src/main.tsx","tests/preview.tsx"])assert.match(await read(p),/<AppearanceProvider>/,p);
  assert.match(await read("app/care/CareWorkspace.tsx"),/<summary>外觀設定<\/summary><AppearanceSettings\//);
});
test("both appearance palettes use readable text, action buttons and status tints",async()=>{
  const css=await read("app/care/reference-dashboard.css");
  function luminance(hex){return hex.match(/../g).map(x=>parseInt(x,16)/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4).reduce((l,x,i)=>l+x*[.2126,.7152,.0722][i],0);}
  const palettes=[...css.matchAll(/^:root(?::not\(\[data-theme="dark"\]\)|\[data-theme="dark"\]) \{\n([\s\S]*?)\n\}/gm)];
  assert.equal(palettes.length,2);
  for(const match of palettes){
    const tokens=Object.fromEntries([...match[1].matchAll(/--([a-z-]+):#([0-9a-f]+);/g)].map(([,name,val])=>[name,val.length===3?val.split("").map(c=>c+c).join(""):val]));
    const pairs=[["primary-text","app-background"],["action-text","action-fill"],...["blue","violet","mint","peach"].map(t=>[t+"-text",t+"-surface"])];
    for(const [fg,bg] of pairs){assert.ok(tokens[fg]&&tokens[bg],`${fg} and ${bg} are declared`);const x=luminance(tokens[fg]),y=luminance(tokens[bg]);assert.ok((Math.max(x,y)+.05)/(Math.min(x,y)+.05)>=4.5,`${fg} on ${bg}`);}
  }
});
