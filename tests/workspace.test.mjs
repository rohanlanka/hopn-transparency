import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createApi } from '../backend.mjs';
import { makeStore } from '../storage.mjs';

async function fixture(t) {
  const dir = await mkdtemp(join(tmpdir(),'hopn-test-'));
  const password = 'Synthetic-test-password';
  const env = { HOPN_DB_PATH:join(dir,'test.sqlite'), HOPN_DEMO_A_PASSWORD:password, HOPN_DEMO_B_PASSWORD:password };
  let store, server, origin;
  async function stop() {
    if (server) await new Promise(resolve => server.close(resolve));
    if (store) store.close();
    server = store = null;
  }
  async function restart() {
    await stop();
    store = await makeStore(env);
    server = createServer(createApi(store,env));
    await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
    origin = 'http://127.0.0.1:'+server.address().port;
  }
  t.after(async () => { await stop(); await rm(dir,{recursive:true,force:true}); });
  await restart();
  async function call(path, { cookie, method = 'GET', body } = {}) {
    const response = await fetch(origin+'/api/service?hopnPath='+encodeURIComponent(path),{method,headers:{
      ...(cookie ? { Cookie:cookie } : {}), ...(body ? {'Content-Type':'application/json'} : {})
    },body:body && JSON.stringify(body)});
    return { status:response.status, data:await response.json(), cookie:response.headers.get('set-cookie')?.split(';')[0] };
  }
  const login = email => call('login',{method:'POST',body:{email,password}});
  const a = await login('admin-a@example.test'), b = await login('admin-b@example.test');
  assert.equal(a.status,200); assert.equal(b.status,200);
  return { call, a:a.cookie, b:b.cookie, restart, password };
}

test('Tenant A cannot read, edit, import or query Tenant B through the HTTP API', async t => {
  const { call,a,b } = await fixture(t);
  const other = await call('org/demo-b/workspace',{cookie:b});
  const target = other.data.audit.find(row => row.record.id === 'HUB');
  assert.equal(target.record.name,'Birch Mobility');
  const originalCount = other.data.audit.length;
  for (const [path,method,body] of [
    ['workspace','GET'], ['admin','GET'],
    ['records/'+target.key,'PATCH',{record:{...target.record,name:'Cross-tenant edit'}}],
    ['import','POST',{records:[target.record]}],
    ['query','POST',{question:'Which products depend on materials from region Copperbelt?'}],
    ['scenario','POST',{org:'T4-1',signal:'verified'}]
  ]) {
    const response = await call('org/demo-b/'+path,{cookie:a,method,body});
    assert.equal(response.status,404,path);
    assert.deepEqual(response.data,{error:'Organisation unavailable'});
  }
  assert.equal((await call('org/demo-a/records/'+target.key,{cookie:a,method:'PATCH',body:{record:target.record}})).status,404);
  const after = await call('org/demo-b/workspace',{cookie:b});
  assert.equal(after.data.audit.length,originalCount);
  assert.equal(after.data.audit.find(row => row.key === target.key).record.name,'Birch Mobility');
  assert.equal(after.data.scenarios.length,0);
});

test('invitation redemption is single-use, roles are enforced and audit persists', async t => {
  const { call,a,restart,password } = await fixture(t);
  async function member(role) {
    const email = role.toLowerCase()+'@example.test';
    const invite = await call('org/demo-a/invite',{cookie:a,method:'POST',body:{email,role}});
    assert.equal(invite.status,201);
    const token = new URLSearchParams(new URL(invite.data.link,'http://localhost').hash.slice(1)).get('invite');
    const opts = {method:'POST',body:{email,password,invite:token}};
    const accepted = await call('accept',opts);
    assert.equal(accepted.status,200);
    assert.equal((await call('accept',opts)).status,400);
    return accepted.cookie;
  }
  const viewer = await member('Viewer'), analyst = await member('Analyst');
  assert.equal((await call('org/demo-a/workspace',{cookie:viewer})).status,200);
  assert.equal((await call('org/demo-a/scenario',{cookie:viewer,method:'POST',body:{org:'T4-1',signal:'verified'}})).status,403);
  assert.equal((await call('org/demo-a/import',{cookie:viewer,method:'POST',body:{records:[{}]}})).status,403);
  const admin = await call('org/demo-a/admin',{cookie:a});
  const settings = {name:admin.data.name,pass:95,flag:85,quarantine:35};
  assert.equal((await call('org/demo-a/settings',{cookie:analyst,method:'PATCH',body:settings})).status,403);
  assert.equal((await call('org/demo-a/settings',{cookie:a,method:'PATCH',body:settings})).status,200);
  const data = await call('org/demo-a/workspace',{cookie:analyst});
  const entry = data.data.audit.find(row => row.record.id === 'R4-9');
  assert.equal(entry.route,'Quarantine');
  const decision = (cookie,state) => call('org/demo-a/decision/'+entry.key,{cookie,method:'POST',body:{state,note:'Test review'}});
  assert.equal((await decision(analyst,'approved')).status,403);
  assert.equal((await decision(analyst,'proposed')).status,200);
  assert.equal((await decision(a,'approved')).status,200);
  const scenario = await call('org/demo-a/scenario',{cookie:analyst,method:'POST',body:{org:'T4-1',signal:'rumor'}});
  assert.equal(scenario.data.status,'Human review required');
  assert.equal(scenario.data.event.classification,'Simulated');
  assert.equal(scenario.data.event.automaticAction,false);
  await restart();
  const saved = await call('org/demo-a/workspace',{cookie:viewer});
  assert.equal(saved.data.scenarios.length,1);
  assert.equal(saved.data.audit.find(row => row.key === entry.key).route,'Pass with flag');
  const log = await call('org/demo-a/admin',{cookie:a});
  assert.ok(log.data.audit.some(row => row.action === 'quarantine.approved'));
});
