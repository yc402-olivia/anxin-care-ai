import test from "node:test";
import assert from "node:assert/strict";
import {guideSteps,practiceTasks,readGuide} from "../app/care/guideModel.ts";

const writer={can_contribute:true,can_manage:false};
const reader={can_contribute:false,can_manage:false};
const ids=items=>items.map(item=>item.id);
test("guide explains available destinations without steering viewers to actions they cannot use",()=>{
  assert.deepEqual(ids(guideSteps(writer)),["home","add","records","reminders"]);
  assert.deepEqual(ids(guideSteps(reader)),["home","records","reminders"]);
  assert.doesNotMatch(guideSteps(reader).map(s=>s.text).join(""),/新增|點「回報」/);
});
test("practice links require the active space grant, not a previous role",()=>{
  assert.deepEqual(ids(practiceTasks({...writer,can_manage:true})),["add","records","reminders","members"]);
  assert.deepEqual(ids(practiceTasks(writer)),["add","records","reminders"]);
  assert.deepEqual(ids(practiceTasks(reader)),["records","reminders"]);
});
test("tutorial preferences recover from missing or corrupt data and retain only UI steps",()=>{
  for(const raw of [null,"bad","null","{}",'{"stage":"hidden","visited":{}}'])
    assert.deepEqual(readGuide(raw),{stage:"tour",visited:[]});
  assert.deepEqual(readGuide('{"stage":"practice","visited":["records","records","unknown"],"extra":true}'),{stage:"practice",visited:["records"]});
  assert.deepEqual(readGuide('{"stage":"hidden","visited":[]}'),{stage:"hidden",visited:[]});
});
