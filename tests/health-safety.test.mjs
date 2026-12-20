import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import {assessPreview,healthDetails,inspectMeasurement,normalizeValue,parseHealthNumber,validateMeasurement} from '../app/care/healthMetrics.ts';
import {measurementSeries} from '../app/care/part2Model.ts';
import {handleCareRequest} from '../server/care/api.ts';
import {familyDatabase,identities} from './helpers/family-db.mjs';

const measured_at='2026-12-02T01:00:00Z',now=new Date('2026-12-02T03:00:00Z');
const kind=(measurement_type,value,unit,context='unknown')=>({measurement_type,unit,value:typeof value==='number'?{value}:value,context,adult_example:true,measured_at});
const bp=(systolic,diastolic)=>kind('blood_pressure',{systolic,diastolic},'mmHg','resting');
const oxygen=n=>kind('oxygen_saturation',n,'%','resting');
const glucose=(n,unit='mg/dL',context='fasting')=>kind('blood_glucose',n,unit,context);
const temperature=(n,context='oral',unit='°C')=>kind('temperature',n,unit,context);

test('health parser accepts localized decimals without truncation; rejects empty, letters, exponent and ambiguous input',()=>{
 for(const [raw,n] of [['36.7',36.7],['68.450',68.45],['５．６',5.6],['3,8',3.8],['０，５',0.5]])assert.equal(parseHealthNumber(raw,3).value,n);
 for(const raw of ['', '   ','abc','36..5','12e5','NaN','Infinity','+5','-5','120abc','128/76','<script>','36.','1,000.5','👩'])assert.ok(parseHealthNumber(raw,3).error,raw);
 assert.ok(parseHealthNumber('68.4567',3).error);assert.ok(parseHealthNumber('76.5',0).error);
 assert.equal(parseHealthNumber('68.450',3).original,'68.450');
});
test('ordinary, unusual and critical readings all pass input integrity if authentic numeric measurements',()=>{
 for(const input of [bp(118,76),bp(165,105),bp(190,125),bp(75,45),kind('pulse',72,'bpm'),kind('pulse',55,'bpm'),temperature(36.7),temperature(38.5),temperature(34.8,'rectal'),oxygen(98),oxygen(94),oxygen(88),kind('weight',68.45,'kg'),glucose(95),glucose(45),glucose(5.6,'mmol/L')])assert.equal(validateMeasurement(input,now),null,JSON.stringify(input));
 assert.equal(validateMeasurement(oxygen(105),now),'請輸入有效的血氧百分比（0–100%）。');
 for(const input of [oxygen(-10),kind('weight',-1,'kg'),kind('weight',0,'kg'),{...oxygen(98),value:{value:Infinity}},{...oxygen(98),value:{value:NaN}},{...bp(120,76),measured_at:'2026-12-01T24:00:00Z'}])assert.ok(validateMeasurement(input,now));
 for(const input of [bp(1000,900),bp(76,128),temperature(98.6),oxygen(0)]){
   assert.equal(inspectMeasurement(input,now).state,'SUSPECTED_INPUT_ERROR');
   assert.ok(validateMeasurement(input,now));assert.ok(validateMeasurement({...input,quality:'UNVERIFIED'},now));
   assert.equal(validateMeasurement({...input,quality:'UNVERIFIED',confirmed:true},now),null);
 }
});
test('preview reference comparisons handle inclusive/exclusive boundaries and require appropriate context',()=>{
 const prior=(input,state)=>assert.equal(assessPreview(input,now).reference,state);
 const clinical=(input,state)=>assert.equal(assessPreview(input,now).clinical,state);
 prior(bp(119,79),'IN_REFERENCE');prior(bp(120,79),'OUT_OF_REFERENCE');prior(bp(130,79),'OUT_OF_REFERENCE');
 clinical(bp(180,120),'NO_ALERT_MATCH');clinical(bp(181,120),'CLINICAL_ALERT');clinical(bp(180,121),'CLINICAL_ALERT');
 assert.equal(assessPreview(bp(190,55),now).labels.length,2);
 clinical(oxygen(88),'CLINICAL_ALERT');clinical(oxygen(92),'NO_ALERT_MATCH');prior(oxygen(92),'OUT_OF_REFERENCE');prior(oxygen(95),'IN_REFERENCE');prior(oxygen(100),'IN_REFERENCE');
 clinical(glucose(53.99),'CLINICAL_ALERT');clinical(glucose(54),'NO_ALERT_MATCH');prior(glucose(54),'OUT_OF_REFERENCE');prior(glucose(70),'IN_REFERENCE');
 clinical(glucose(2.99,'mmol/L'),'CLINICAL_ALERT');clinical(glucose(3,'mmol/L'),'NO_ALERT_MATCH');prior(glucose(3.9,'mmol/L'),'IN_REFERENCE');
 prior(glucose(140,'mg/dL','after_meal'),'NOT_ASSESSED');
 prior(kind('pulse',55,'bpm','exercise'),'NOT_ASSESSED');prior(kind('pulse',55,'bpm','resting'),'OUT_OF_REFERENCE');
 prior(temperature(38.5,'forehead'),'NOT_ASSESSED');prior(temperature(38.5),'OUT_OF_REFERENCE');
 clinical(temperature(34.8,'rectal'),'CLINICAL_ALERT');clinical(temperature(95,'rectal','°F'),'NOT_ASSESSED');
 prior({...bp(190,125),adult_example:false},'NOT_ASSESSED');prior({...bp(190,125),context:'unknown'},'NOT_ASSESSED');
});
test('preserve official demo assessment after confirmation, store original units, and exclude failed & unverified data from graphs',()=>{
 const weight={...kind('weight',68.45,'kg'),original:['68.450']};
 assert.deepEqual(healthDetails(weight,false,now).original,['68.450']);
 const reading=glucose(5.6,'mmol/L');
 assert.ok(Math.abs(normalizeValue('blood_glucose','mmol/L',reading.value).value-100.9008)<0.00001);
 assert.equal(normalizeValue('temperature','°F',{value:98.6}).value,37);
 assert.equal(healthDetails(bp(190,125),false,now).assessment.clinical,'NOT_ASSESSED');
 const inputs=[{...bp(190,125),confirmed:true},{...bp(1000,900),quality:'UNVERIFIED',confirmed:true},{...bp(0,0),value:{unavailable:true},quality:'FAILED',device_note:'E2'}];
 const rows=inputs.map((input,index)=>({...input,id:String(index),details:healthDetails(input,true,now)}));
 assert.equal(rows[0].details.assessment.clinical,'CLINICAL_ALERT');assert.equal(rows[0].details.confirmed_at,now.toISOString());
 const stats=measurementSeries(rows,'blood_pressure','2026-12-02');assert.equal(stats.count,1);assert.equal(stats.excluded,2);assert.equal(stats.average,190);assert.equal(stats.secondaryAverage,125);
});
test('HTTP validation preserves raw data, does not accept client-supplied clinical decisions or bypass auth',async()=>{
 const keys=['SUPABASE_URL','SUPABASE_PUBLISHABLE_KEY'],saved=Object.fromEntries(keys.map(k=>[k,process.env[k]]));let last=null;
 process.env.SUPABASE_URL='https://synthetic.invalid';process.env.SUPABASE_PUBLISHABLE_KEY='synthetic-test-key';
 const transport={authenticate:async()=>({user:{id:identities.admin},accessToken:'synthetic-token'}),fetch:async(_url,init)=>{last=JSON.parse(init.body);return Response.json([last]);}};
 const handle=(input,extras={},deps=transport)=>{
   const {adult_example,...reading}=input;
   return handleCareRequest(new Request('https://test.invalid/api/health-measurements',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:crypto.randomUUID(),elderly_profile_id:crypto.randomUUID(),...reading,...extras})}),'health-measurements',deps);
 };
 try {
   assert.equal((await handle(bp(190,125),{}, {...transport,authenticate:async()=>({response:Response.json({}, {status:401})})})).status,401);
   for(const sample of [bp(1000,900),oxygen(105)])assert.equal((await handle(sample)).status,400);
   assert.equal((await handle(bp(190,125),{details:{assessment_mode:'demo'}})).status,400);
   assert.equal(last,null);
   assert.equal((await handle({...bp(190,125),confirmed:true})).status,201);assert.equal(last.value.systolic,190);assert.equal(last.details.assessment.clinical,'NOT_ASSESSED');
   assert.equal((await handle({...bp(1000,900),quality:'UNVERIFIED',confirmed:true})).status,201);assert.equal(last.details.normalized,null);
   assert.equal((await handle({...kind('weight',68.45,'kg'),original:['68.450']})).status,201);assert.deepEqual(last.details.original,['68.450']);
 }finally{for(const key of keys)if(saved[key]===undefined)delete process.env[key];else process.env[key]=saved[key];}
});
test('real isolated PostgreSQL enforces write integrity, retains valid unusual readings and excludes other families',async()=>{
 const {db,as,legacy}=await familyDatabase();
 const insert=(input,details=healthDetails(input,false,now))=>db.query("insert into public.care_health_measurements(elderly_profile_id,measurement_type,value,unit,measured_at,details) values($1,$2,$3,$4,$5,$6) returning value,details",[legacy.id,input.measurement_type,JSON.stringify(input.value),input.unit,input.measured_at,JSON.stringify(details)]);
 try{
   for(const input of [bp(75,45),bp(190,125),glucose(45),temperature(34.8,'rectal'),oxygen(88),kind('weight',68.45,'kg'),kind('respiratory_rate',12,'次/分','resting')])assert.deepEqual((await insert(input)).rows[0].value,input.value);
   for(const input of [bp(1000,900),oxygen(105),temperature(98.6)])await assert.rejects(insert(input));
   assert.equal((await insert({...bp(1000,900),quality:"UNVERIFIED",confirmed:true})).rows[0].details.quality,'UNVERIFIED');
   assert.equal((await insert({...oxygen(0),value:{unavailable:true},quality:"FAILED"})).rows[0].details.quality,'FAILED');
   await assert.rejects(insert(bp(190,125),healthDetails(bp(190,125),true,now)));
   await as(identities.outsider);await assert.rejects(insert(bp(190,125)));assert.equal((await db.query('select * from public.care_health_measurements')).rows.length,0);
 }finally{await db.close();}
});
test('accessible input keeps raw text and explicit confirmation independent from theme',async()=>{
 const source=await readFile(new URL('../app/care/MeasurementEntry.tsx',import.meta.url),'utf8');
 assert.match(source,/type="text" name=\{key\} inputMode/);assert.doesNotMatch(source,/type="number"|parseInt/);
 assert.match(source,/aria-describedby/);assert.match(source,/if\(lock.current\)return/);assert.match(source,/保留未驗證原始紀錄/);
 assert.match(source,/demo\?input:\{\.\.\.input,adult_example:false\}/);
});
