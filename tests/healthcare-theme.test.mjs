import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
const read=file=>readFile(new URL('../'+file,import.meta.url),'utf8');
const css=await read('app/globals.css');
const root=css.match(/:root\s*\{([^}]+)\}/)[1];
const tokens=Object.fromEntries([...root.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})\s*;/gi)].map(([,name,value])=>[name,value]));
function luminance(hex) {
  return hex.slice(1).match(/../g).map(value=>parseInt(value,16)/255).map(value=>value<=0.04045 ? value/12.92 : ((value+0.055)/1.055)**2.4).reduce((total,value,index)=>total+value*[0.2126,0.7152,0.0722][index],0);
}
function contrast(a,b) { const x=luminance(a),y=luminance(b); return (Math.max(x,y)+0.05)/(Math.min(x,y)+0.05); }
test('clinical theme uses the approved palette and adequate contrast for visual pairs in use',()=>{
  assert.deepEqual(Object.fromEntries(['app-background','primary-surface','surface-subtle','primary-text','secondary-text','muted-text','border','brand-primary','technology-accent','success','warning','critical'].map(k=>[k,tokens[k]])),{
    'app-background':'#f6f8fa','primary-surface':'#ffffff','surface-subtle':'#f1f4f7','primary-text':'#14212e','secondary-text':'#526174','muted-text':'#64748b',border:'#e2e8f0','brand-primary':'#176b87','technology-accent':'#2563eb',success:'#16805a',warning:'#b45309',critical:'#b91c1c'
  });
  for (const text of ['primary-text','secondary-text','brand-primary']) for (const surface of ['primary-surface','app-background','surface-subtle'])
    assert.ok(contrast(tokens[text],tokens[surface])>=4.5,`${text} on ${surface}`);
  for (const fill of ['brand-primary','green-dark','technology-accent']) assert.ok(contrast('#ffffff',tokens[fill])>=4.5,fill);
});
test('control boundaries and focus meet 3:1 on app surfaces',()=>{
  for (const key of ['control-line','technology-accent']) for (const background of ['primary-surface','app-background','surface-subtle','green-soft','orange-soft']) assert.ok(contrast(tokens[key],tokens[background])>=3,`${key} on ${background}`);
});
test('shared controls preserve accessible states, calendar selection and integrated visual variants',async()=>{
  const care=await read('app/care/clinical-components.css');
  const shell=await read('app/care/app-design.css');
  const schedule=await read('app/care/schedule.css');
  const login=await read('app/care/CareLoginScreen.tsx');
  const dialog=await read('app/care/components.tsx');
  assert.match(root,/--radius-card:\s*10px/); assert.match(root,/--radius-control:\s*8px/);
  assert.match(care,/\.task-card\.is-done/);
  assert.match(shell,/:focus-visible/);
  assert.match(css,/:is\(button, a, input, select, textarea, summary\):focus-visible/);
  assert.match(css,/@media \(prefers-reduced-motion: reduce\)[\s\S]*animation: none !important/);
  assert.match(care,/\.care-dialog > header/);
  assert.match(dialog,/dialog\.showModal\(\)/);
  assert.match(login,/<EntryBrand\/>[\s\S]*aria-live="polite"[\s\S]*className="login-form"/);
  assert.match(schedule,/\.anx-schedule-entry-time/);
  assert.match(schedule,/\[aria-pressed="true"\]/);
});
