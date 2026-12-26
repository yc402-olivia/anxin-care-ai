import test from "node:test";
import assert from "node:assert/strict";
import {suggestDrugs} from "../app/care/drugSuggestions.ts";
test("prefix, script threshold, and limit",()=>{
  assert.deepEqual(suggestDrugs("p",[]),[]);
  assert.equal(suggestDrugs(" PENI ",[])[0].name,"Penicillin");
  assert.equal(suggestDrugs("盤",[])[0].name,"盤尼西林");
  assert.equal(suggestDrugs("阿斯",[])[0].name,"阿斯匹林");
  assert.ok(suggestDrugs("in",[]).length<=5);
});
test("saved names and aliases are excluded, unmatched input remains manual",()=>{
  assert.ok(!suggestDrugs("peni",["盤尼西林"]).some(r=>r.name==="Penicillin"));
  assert.deepEqual(suggestDrugs("asp",["ASPIRIN"]),[]);
  assert.deepEqual(suggestDrugs("UnlistedName",[]),[]);
});

import {indexDrugs,normalizeDrug} from "../app/care/drugSuggestions.ts";
import catalog from "../app/care/drug-catalog.json" with {type:"json"};
const index=indexDrugs(catalog.rows);
test("catalog supports bilingual product names, ingredients and US brands",()=>{
  assert.ok(index.length>100000);
  assert.ok(index.every(row=>row.name.length>0 && row.name.length<=512));
  const product=suggestDrugs("普拿疼",[],index).find(row=>/panadol/i.test(row.detail));
  assert.ok(product);
  assert.ok(suggestDrugs(product.detail,[],index).some(row=>row.name===product.name));
  assert.ok(!suggestDrugs(product.detail,[product.name],index).some(row=>row.name===product.name));
  assert.match(suggestDrugs("Ｚｅｐｂ",[],index)[0].name,/^Zepbound /);
  assert.equal(normalizeDrug(suggestDrugs("metfor",[],index)[0].name),"metformin");
});
test("catalog keeps shortcuts first, deduplicates and allows unmatched manual names",()=>{
  const rows=suggestDrugs("peni",[],index);
  assert.equal(rows[0].name,"Penicillin");
  assert.equal(new Set(rows.map(r=>normalizeDrug(r.name))).size,rows.length);
  assert.ok(!suggestDrugs("peni",["盤尼西林"],index).some(row=>normalizeDrug(row.name)==="penicillin"));
  assert.deepEqual(suggestDrugs("unlisted-drug-example",[],index),[]);
});

test("Chinese selection stays Chinese and long names remain selectable",()=>{
  assert.equal(suggestDrugs("青黴",[],index)[0].name,"青黴素");
  const long=index.find(r=>r.name.length>80 && r.name.length<120 && r.name.startsWith("A"));
  assert.ok(suggestDrugs(long.name.slice(0,75),[],index).some(r=>r.name===long.name));
  assert.equal(catalog.skippedOver512,0);
});
test("one suggestion per quantitative formula, exact product wins and unknown strengths stay separate",()=>{
  const db=indexDrugs([
    ["甲藥錠","Example tablet",1,1],["乙藥膠囊","Example capsule",1,1],
    ["丙藥高劑量","Example forte",1,2],["丁藥複方","Example plus",1,3],
    ["戊藥","Example A",1,0],["己藥","Example B",1,0]
  ]);
  assert.deepEqual(suggestDrugs("藥",[],db).map(r=>r.name),["甲藥錠","丙藥高劑量","丁藥複方","戊藥","己藥"]);
  assert.equal(suggestDrugs("乙藥",[],db)[0].name,"乙藥膠囊");
  assert.equal(suggestDrugs("Example capsule",[],db)[0].name,"乙藥膠囊");
  assert.equal(suggestDrugs("乙藥",["甲藥錠"],db).length,0);
});
test("real catalog keeps distinct strengths while grouping brands",()=>{
  const results=suggestDrugs("Zepbound",[],index);
  assert.ok(results.length>=3);
  assert.equal(new Set(results.map(r=>r.group)).size,results.length);
  assert.ok(index.some(r=>r.name.startsWith("Mounjaro ") && results.some(x=>x.group===r.group)));
});
