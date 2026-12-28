import * as transport from '../lib/mfa-transport.ts';
import * as mfa from '../lib/mfa.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import ts from 'typescript';
import * as access from '../lib/access.ts';
const src=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
test('retired UI, callback and diagnostics absent',()=>{
 for(const f of ['app/admin/recovery/route.ts','public/preview-check.html','public/preview-check.js'])assert.equal(existsSync(new URL('../'+f,import.meta.url)),false);
 assert.doesNotMatch(src('app/admin/actions.ts')+src('app/admin/controls.tsx')+src('app/admin/page.tsx'),/reset|recover|updateUser|verifyOtp|new-password/i);
});
test('retired intents fail before provider access and password plus original TOTP still work',async()=>{
 const id='fixture',origin='https://owner.invalid',api={},calls=[];
 const user={id,factors:[{id:'existing',factor_type:'totp',status:'verified'}]};
 let aal='aal1';
 const auth={signInWithPassword:async()=>{calls.push('login');return {data:{user}}},
 getClaims:async()=>({data:{claims:{sub:id,role:'authenticated',session_id:'fixture',exp:Date.now()/1000+60,aal}}}),
 getUser:async()=>({data:{user}}),mfa:{listFactors:async()=>({data:{all:user.factors}}),
 challenge:async({factorId})=>{calls.push(factorId);return {data:{id:"fixture"}}}, verify:async()=>{aal="aal2";return {data:{}}}},
 signOut:async({scope})=>{calls.push(scope);return {}}};
 const client={auth,rpc:async()=>({data:true})};
 const deps={'../../lib/mfa-transport':transport,'../../lib/mfa':mfa,'../../lib/access':access,'../../lib/server':{session:async()=>({env:{id,origin,url:origin},client})},
 'next/headers':{headers:async()=>new Headers({origin}),cookies:async()=>({getAll:()=>[]})},
 'next/navigation':{redirect:path=>calls.push(path)}};
 const code=ts.transpileModule(src('app/admin/actions.ts'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 new Function('exports','require',code)(api,k=>deps[k]);
 const run=intent=>{
  const f=new FormData();for(const [k,v] of Object.entries({intent,email:'fixture@example.invalid',password:crypto.randomUUID(),code:'000000'}))f.set(k,v);
  return api.ownerAction({},f);
 };
 for(const intent of ['request','recover','password','unknown'])assert.match((await run(intent)).message,/AUTH-SESSION/);
 assert.deepEqual(calls,[]);
 await run('login');assert.equal(await access.access(client,id),'challenge');
 await run('verify');assert.equal(await access.access(client,id),'owner');
 await run('logout');assert.deepEqual(calls,['login','/admin/','existing','/admin/','local','/admin/']);
});
