import assert from 'node:assert/strict';
import test from 'node:test';
import { authenticateRequest } from '../server/auth.ts';

test('shared authentication verifies bearer sessions with Supabase, bounds requests and handles outages safely', async () => {
  const original={fetch:globalThis.fetch,url:process.env.SUPABASE_URL,key:process.env.SUPABASE_PUBLISHABLE_KEY};
  const calls=[]; let mode='valid';
  process.env.SUPABASE_URL='https://auth-test.invalid'; process.env.SUPABASE_PUBLISHABLE_KEY='test-publishable';
  globalThis.fetch=async (url,options) => {
    calls.push({url,options});
    if (mode==='network') throw new Error('PRIVATE_NETWORK_ERROR');
    if (mode==='outage') return Response.json({message:'PRIVATE_PROVIDER_DETAIL'},{status:503});
    if (mode==='invalid') return Response.json({message:'PRIVATE_PROVIDER_DETAIL'},{status:401});
    if (mode==='bad-user') return Response.json({id:null});
    return Response.json({id:'12345678-1234-4234-8234-123456789012',email:null});
  };
  const request=token => new Request('https://local.test/api/families',{headers:token ? {Authorization:`Bearer ${token}`} : {}});
  try {
    assert.equal((await authenticateRequest(request())).response.status,401);
    assert.equal((await authenticateRequest(request('x'.repeat(8193)))).response.status,401);
    assert.equal(calls.length,0);
    const success=await authenticateRequest(request('synthetic-token'));
    assert.equal(success.user.id,'12345678-1234-4234-8234-123456789012');
    assert.equal(calls[0].url,'https://auth-test.invalid/auth/v1/user');
    assert.equal(calls[0].options.headers.Authorization,'Bearer synthetic-token');
    assert.equal(calls[0].options.cache,'no-store'); assert.ok(calls[0].options.signal);
    for (const [next,status] of [['invalid',401],['bad-user',401],['outage',502],['network',502]]) {
      mode=next; const result=await authenticateRequest(request('synthetic-token'));
      assert.equal(result.response.status,status); assert.doesNotMatch(await result.response.text(),/PRIVATE_/);
    }
  } finally {
    globalThis.fetch=original.fetch;
    for (const [name,value] of [['SUPABASE_URL',original.url],['SUPABASE_PUBLISHABLE_KEY',original.key]]) { if (value===undefined) delete process.env[name]; else process.env[name]=value; }
  }
});
