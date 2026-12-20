import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { handleCareRequest } from '../server/care/api.ts';
import { recordInput } from '../server/care/validation.ts';
import { familyDatabase, identities as ids } from './helpers/family-db.mjs';

const user='12345678-1234-4234-8234-123456789012';
const entity='22345678-1234-4234-8234-123456789012';
const request=(resource,method='GET',data,query='') => new Request(`https://local.test/api/${resource}${query}`,{method,headers:{Authorization:'Bearer synthetic-session','Content-Type':'application/json'},body:data===undefined ? undefined : JSON.stringify(data)});
const auth=async () => ({user:{id:user,email:null},accessToken:'synthetic-session'});
const env = () => {
  const original={url:process.env.SUPABASE_URL,key:process.env.SUPABASE_PUBLISHABLE_KEY};
  process.env.SUPABASE_URL='https://synthetic.invalid'; process.env.SUPABASE_PUBLISHABLE_KEY='synthetic-publishable-key';
  return () => { for (const [name,value] of [['SUPABASE_URL',original.url],['SUPABASE_PUBLISHABLE_KEY',original.key]]) { if (value===undefined) delete process.env[name]; else process.env[name]=value; } };
};

test('care API requires a verified session before reading input or contacting the Data API', async () => {
  let calls=0;
  const response=await handleCareRequest(request('families','POST',{name:'test'}),'families',{authenticate:async () => ({response:Response.json({error:{code:'AUTH_REQUIRED'}},{status:401})}),fetch:async () => { calls++; throw new Error('must not fetch'); }});
  assert.equal(response.status,401); assert.equal(calls,0);
});
test('care API strictly validates input, bounds bodies/pagination and never trusts author/role metadata', async () => {
  const restore=env(); let calls=0;
  const dependencies={authenticate:auth,fetch:async () => { calls++; return Response.json([]); }};
  try {
    for (const [resource,method,data,query] of [
      ['families','POST',{name:' ',role:'admin'}], ['families','POST',{name:'test',created_by:entity}],
      ['elders','POST',{family_id:entity,name:'test',user_id:entity}],
      ['elders','POST',{family_id:entity,name:'test',birth_date:'2026-02-30'}],
      ['family-members','POST',{family_id:entity,user_id:user,role:'owner'}],
      ['elder-access','POST',{elderly_profile_id:entity,member_id:user,allowed:'true'}],
      ['care-records','POST',{elderly_profile_id:entity,record_date:'2026-01-01',category:'other',notes:'test',created_by:entity}],
      ['care-records','PATCH',{id:entity,notes:'test',expected_version:0}],
      ['care-records','DELETE',{id:entity,expected_version:1,elderly_profile_id:user}],
      ['families','GET',undefined,'?limit=101'], ['families','GET',undefined,'?offset=-1'],
      ['families','GET',undefined,'?limit=1&limit=2'], ['elders','GET',undefined,'?id=bad.or.id'],
      ['care-records','GET',undefined,'?elderly_profile_id=bad'],
      ['families','POST',{name:'test'},'?user_id=untrusted'],
    ]) assert.equal((await handleCareRequest(request(resource,method,data,query || ''),resource,dependencies)).status,400,`${resource} ${method} ${query || ''}`);
    const large=new Request('https://local.test/api/families',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:'x'.repeat(20001)})});
    assert.equal((await handleCareRequest(large,'families',dependencies)).status,413);
    assert.equal((await handleCareRequest(new Request('https://local.test/api/families',{method:'POST',body:'{}'}),'families',dependencies)).status,415);
    assert.equal((await handleCareRequest(new Request('https://local.test/api/families',{method:'POST',headers:{'Content-Type':'application/json'},body:'{'}),'families',dependencies)).status,400);
    assert.equal((await handleCareRequest(request('families','DELETE',{}),'families',dependencies)).status,405);
    assert.equal(calls,0);
    assert.throws(() => recordInput({elderly_profile_id:entity,record_date:'2026-01-01',category:'water',notes:'test',structured_data:[]}));
    assert.throws(() => recordInput({elderly_profile_id:entity,record_date:'2026-01-01',category:'water',notes:'test',event_time:'2026-01-01T08:00:00'}));
    assert.throws(() => recordInput({elderly_profile_id:entity,record_date:'2026-03-02',category:'water',notes:'test',event_time:'2026-02-30T08:00:00+08:00'}));
  } finally { restore(); }
});
test('care API forwards only the caller JWT, uses safe projections, version checks and recoverable archive writes', async () => {
  const restore=env(); const calls=[];
  const dependencies={authenticate:auth,fetch:async (target,options) => { calls.push({url:new URL(target),options}); return Response.json([{id:entity}]); }};
  try {
    assert.equal((await handleCareRequest(request('elders','GET',undefined,`?id=${entity}`),'elders',dependencies)).status,200);
    assert.equal(calls[0].url.pathname,'/rest/v1/rpc/list_care_elders');
    assert.equal(JSON.parse(calls[0].options.body).p_elder_id,entity);
    assert.equal((await handleCareRequest(request('elders','POST',{family_id:entity,name:'測試',care_notes:'  保留原文\n'}),'elders',dependencies)).status,201);
    assert.equal(JSON.parse(calls.at(-1).options.body).user_id,user);
    assert.equal(JSON.parse(calls.at(-1).options.body).care_notes,'  保留原文\n');
    assert.equal((await handleCareRequest(request('care-records','PATCH',{id:entity,expected_version:3,notes:'更正'}),'care-records',dependencies)).status,200);
    assert.equal(calls.at(-1).url.searchParams.get('version'),'eq.3');
    assert.equal((await handleCareRequest(request('care-records','DELETE',{id:entity,expected_version:4}),'care-records',dependencies)).status,200);
    assert.equal(calls.at(-1).options.method,'PATCH'); assert.ok(JSON.parse(calls.at(-1).options.body).archived_at);
    for (const call of calls) { assert.equal(call.options.headers.Authorization,'Bearer synthetic-session'); assert.equal(call.options.headers.apikey,'synthetic-publishable-key'); assert.equal(call.options.cache,'no-store'); }
  } finally { restore(); }
});
test('care API gives safe error messages, neutral missing-resource responses and no provider details', async () => {
  const restore=env();
  try {
    for (const [code,status,expected] of [['42501',403,403],['23514',400,400],['23505',409,409],['PGRST202',404,503],['unknown',500,502]]) {
      const response=await handleCareRequest(request('families'),'families',{authenticate:auth,fetch:async () => Response.json({code,message:'PRIVATE_HEALTH_TEXT',detail:'SQL_AND_TOKEN'},{status})});
      assert.equal(response.status,expected); assert.doesNotMatch(await response.text(),/PRIVATE_HEALTH_TEXT|SQL_AND_TOKEN/);
      assert.equal(response.headers.get('cache-control'),'no-store');
    }
    const deps={authenticate:auth,fetch:async () => Response.json([])};
    assert.equal((await handleCareRequest(request('elders','GET',undefined,`?id=${entity}`),'elders',deps)).status,404);
    assert.equal((await handleCareRequest(request('care-records','PATCH',{id:entity,expected_version:1,notes:'new'}),'care-records',deps)).status,409);
    assert.equal((await handleCareRequest(request('families'),'families',{authenticate:auth,fetch:async () => { throw new Error('NETWORK_PRIVATE'); }})).status,502);
  } finally { restore(); }
});

test('care API + real PostgreSQL RLS reject HTTP IDOR and stale versions (transport/auth are isolated test adapters)', async () => {
  const restore=env(); const fixture=await familyDatabase(); const {db,legacy,record,as}=fixture;
  let identity=ids.admin;
  // Intentionally small PostgREST-compatible test transport, not an application backend.
  const transport=async (target,options) => {
    const url=new URL(target),path=url.pathname.replace('/rest/v1/','');
    await as(identity);
    try {
      if (path==='rpc/list_care_elders') {
        const p=JSON.parse(options.body);
        return Response.json((await db.query('select * from public.list_care_elders($1,$2,$3,$4)',[p.p_family_id,p.p_elder_id,p.p_limit,p.p_offset])).rows);
      }
      assert.equal(path,'care_daily_records');
      const parameters=[]; const clauses=[];
      for (const key of ['id','version','elderly_profile_id']) {
        const filter=url.searchParams.get(key);
        if (filter) { assert.ok(filter.startsWith('eq.')); parameters.push(filter.slice(3)); clauses.push(`${key}=$${parameters.length}`); }
      }
      if (url.searchParams.get('archived_at')==='is.null') clauses.push('archived_at is null');
      let sql='select * from public.care_daily_records';
      if (options.method==='PATCH') {
        const data=JSON.parse(options.body);
        assert.deepEqual(Object.keys(data),['notes']); parameters.push(data.notes);
        sql=`update public.care_daily_records set notes=$${parameters.length}`;
      }
      if (clauses.length) sql+=` where ${clauses.join(' and ')}`;
      if (options.method==='PATCH') sql+=' returning *';
      return Response.json((await db.query(sql,parameters)).rows);
    } catch (error) { return Response.json({code:error.code || 'TEST_ADAPTER_ERROR'},{status:400}); }
  };
  const dependencies={authenticate:async () => ({user:{id:identity,email:null},accessToken:'synthetic-session'}),fetch:transport};
  try {
    identity=ids.outsider;
    assert.equal((await handleCareRequest(request('elders','GET',undefined,`?id=${legacy.id}`),'elders',dependencies)).status,404);
    const unauthorized=await handleCareRequest(request('care-records','GET',undefined,`?elderly_profile_id=${legacy.id}`),'care-records',dependencies);
    assert.deepEqual((await unauthorized.json()).data,[]);
    assert.equal((await handleCareRequest(request('care-records','PATCH',{id:record.id,expected_version:1,notes:'IDOR'}),'care-records',dependencies)).status,409);
    identity=ids.admin;
    assert.equal((await handleCareRequest(request('care-records','PATCH',{id:record.id,expected_version:1,notes:'安全更正'}),'care-records',dependencies)).status,200);
    assert.equal((await handleCareRequest(request('care-records','PATCH',{id:record.id,expected_version:1,notes:'過期版本'}),'care-records',dependencies)).status,409);
    assert.equal((await db.query('select notes from public.care_daily_records where id=$1',[record.id])).rows[0].notes,'安全更正');
  } finally { await db.close(); restore(); }
});

test('both deployment adapters route to the same care handlers before the SPA fallback', async () => {
  const config=await readFile(new URL('../netlify.toml',import.meta.url),'utf8');
  for (const resource of ['families','family-members','elders','elder-access','care-records','health-measurements','space-members','record-history','care-reminders']) {
    for (const file of [`../app/api/${resource}/route.ts`,`../netlify/functions/${resource}.ts`]) {
      const source=await readFile(new URL(file,import.meta.url),'utf8'); assert.match(source,/handleCareRequest/); assert.ok(source.includes(`'${resource}'`));
    }
    assert.ok(config.indexOf(`from = "/api/${resource}"`)<config.indexOf('from = "/*"'));
  }
});
