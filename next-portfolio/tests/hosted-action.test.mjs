import test from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';
import {readFileSync} from 'node:fs';
import * as fields from '../lib/studio-fields.ts';
import * as access from '../lib/access.ts';
test('Studio requires a fresh verified owner and calls only hosted RPCs with the session client',async()=>{
 const src=readFileSync(new URL('../app/admin/content.ts',import.meta.url),'utf8');
 assert.doesNotMatch(src,/review-db|ISOLATED_REVIEW|service_role|createClient/);
 const id=crypto.randomUUID(), origin='https://fixture.invalid';
 let aal='aal1',sub=id,caller=origin,active=true,missing=false;
 const calls=[];
 const client={auth:{
 getClaims:async()=>({data:{claims:{aal,sub,role:'authenticated',session_id:'fixture',exp:Date.now()/1000+60}}}),
 getUser:async()=>({data:{user:{id,factors:[{status:'verified',factor_type:'totp'}]}}})},
 rpc:async(name,args)=>{
  if(name.startsWith('portfolio_owner_'))return {data:active};
  calls.push([name,args]);
  if(missing)return {error:{code:'PGRST202'}};
  return {data:name==='studio_change'?id:name==='studio_check'?true:[]};
 }};
 const ctx={client,env:{origin,id,url:'https://txfxuzmevqomjwracmof.supabase.co'}};
 const modules={'next/headers':{headers:async()=>new Headers({origin:caller})},'../../lib/access':access,'../../lib/server':{session:async()=>ctx},'../../lib/studio-fields':fields};
 const api={};
 new Function('exports','require',ts.transpileModule(src,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(api,k=>modules[k]);
 const run=(op='save',payload={title:'X',summary:'Y'})=>api.content(op,'project',null,null,payload);
 assert.ok((await run()).error);
 aal='aal2';sub='other';assert.ok((await run()).error);
 sub=id;caller='https://other.invalid';assert.ok((await run()).error);
 caller=origin;active=false;assert.ok((await run('list')).error);
 active=true;assert.ok((await run('save',{title:'X',summary:'Y',owner:'bad'})).error);
 assert.equal(calls.length,0);
 assert.equal((await run()).savedId,id);
 assert.deepEqual(calls.map(c=>c[0]),['studio_change','studio_records']);
 assert.ok((await run('check')).rows);
 missing=true;assert.match((await run('list')).error,/006/);
});
