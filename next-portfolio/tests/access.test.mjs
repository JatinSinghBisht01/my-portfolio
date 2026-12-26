import test from 'node:test';
import assert from 'node:assert/strict';
import {settings} from '../lib/config.ts';
import {access,sameOrigin} from '../lib/access.ts';
const id='00000000-0000-4000-8000-000000000001';
const env={SUPABASE_URL:'https://abcdefghijklmnopqrst.supabase.co',SUPABASE_PUBLISHABLE_KEY:'sb_publishable_fixture',PORTFOLIO_OWNER_UUID:id,PORTFOLIO_ORIGIN:'https://example.invalid'};
function stub(changes={},user={},identity=true,ready=true){
 const claims={sub:id,role:'authenticated',session_id:'fixture',exp:Date.now()/1000+60,aal:'aal1',amr:[{method:'password'}],...changes};
 return {auth:{
  getClaims:async()=>({data:{claims}}),
  getUser:async()=>({data:{user:{id,...user}}})
 },rpc:async name=>({data:name==='portfolio_owner_identity'?identity:ready})};
}
const mfa={factors:[{factor_type:'totp',status:'verified'}]};
test('missing or malformed configuration stays closed',()=>{
 assert.equal(settings({}),null);
 assert.equal(settings({...env,SUPABASE_PUBLISHABLE_KEY:'invalid'}),null);
 assert.equal(settings({...env,PORTFOLIO_ORIGIN:'https://example.invalid/redirect'}),null);
 assert.equal(settings(env).id,id);
});
test('exact CSRF origin only',()=>{
 for(const url of [null,'null','https://example.invalid.bad.test','http://example.invalid']) assert.equal(sameOrigin(url,env.PORTFOLIO_ORIGIN),false);
 assert.ok(sameOrigin(env.PORTFOLIO_ORIGIN,env.PORTFOLIO_ORIGIN));
});
test('missing, expired or unverifiable session closed',async()=>{
 assert.equal(await access({auth:{getClaims:async()=>({data:null})}},id),'login');
 assert.equal(await access(stub({exp:1}),id),'login');
 assert.equal(await access({},id),'denied');
});
test('non-owner, anonymous, UUID mismatch and revoked database identity denied',async()=>{
 for(const client of [stub({sub:'other'}),stub({is_anonymous:true}),stub({},{id:'other'}),stub({},mfa,false)]) assert.equal(await access(client,id),'denied');
});
test('first login may enroll only, recovery cannot bypass MFA',async()=>{
 assert.equal(await access(stub(),id),'enroll');
 assert.equal(await access(stub({amr:[{method:'otp'}]}),id),'support');
 assert.equal(await access(stub({},mfa),id),'challenge');
});
test('verified TOTP and live owner check required',async()=>{
 assert.equal(await access(stub({aal:'aal2'},mfa,true,false),id),'denied');
 assert.equal(await access(stub({aal:'aal2'}),id),'support');
 assert.equal(await access(stub({aal:'aal2'},mfa),id),'owner');
});

import {authFailure} from '../lib/auth-errors.ts';
test('safe classifications never echo provider text',()=>{
 for(const [detail,code] of [[{status:429},'AUTH-LIMIT'],[{name:'AuthRetryableFetchError'},'AUTH-NET'],[{code:'invalid_credentials'},'AUTH-LOGIN'],[{status:500},'AUTH-PROVIDER']]){
  const result=authFailure({...detail,message:'private fixture'});
  assert.ok(result.message.includes(code));assert.ok(!result.message.includes('private fixture'));
 }
});
test('RPC errors and expired user lookups stay closed with distinct diagnostics',async()=>{
 const client=stub({aal:'aal2'},mfa);
 client.rpc=async n=>n==='portfolio_owner_identity'?{data:true}:{error:true};
 assert.equal(await access(client,id),'factor');
 client.rpc=async()=>({error:true});
 assert.equal(await access(client,id),'rpc');
 client.auth.getUser=async()=>({data:{user:null},error:true});
 assert.equal(await access(client,id),'jwt');
});
