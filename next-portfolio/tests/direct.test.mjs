const fixtureRefresh = 'rotated-fixture';
import test from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {NextRequest}=require('next/server');
function load(file){
 const code=ts.transpileModule(readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const obj={};new Function('exports','require',code)(obj,n=>n==='./access'?load('lib/access.ts'):require(n));return obj;
}
const {directHandler}=load('lib/direct-session.ts');
const cfg={origin:'https://review.invalid',url:'https://fixture.supabase.co',key:'fixture',id:'owner'};
const enc=o=>Buffer.from(JSON.stringify(o)).toString('base64url');
function request(body,cookie='',extra={}){
 const str=JSON.stringify(body);
 return new NextRequest(cfg.origin+'/admin/direct/session/',{method:'POST',headers:{'content-type':'application/json','content-length':String(Buffer.byteLength(str)),'sec-fetch-site':'same-origin',origin:cfg.origin,cookie,...extra},body:str});
}
for(const mode of ['success','wrong-owner','aal1','no-factor','revoked','denied','foreign','wrong-site','stale-cookie','no-nonce','disabled','oversize']){
 test(mode,async()=>{
  let rotations=0;
  const handler=directHandler(async input=>{
   const p=new URL(input).pathname;
   const user={id:mode==='wrong-owner'?'other':'owner',is_anonymous:false,factors:mode==='no-factor'?[]:[{status:'verified',factor_type:'totp',id:'fixture'}]};
   if(p.endsWith('/token')){
    rotations++;
    const jwt=enc({alg:'HS256',typ:'JWT'})+'.'+enc({sub:user.id,role:'authenticated',aal:mode==='aal1'?'aal1':'aal2',session_id:'fake',exp:Math.floor(Date.now()/1000)+1800})+'.Zml4dHVyZQ';
    return Response.json({user,access_token:jwt,refresh_token:fixtureRefresh,expires_in:1800,token_type:'bearer'});
   }
   if(p.endsWith('/user'))return Response.json(user);
   if(p.endsWith('/portfolio_owner_identity'))return Response.json(mode!=='revoked');
   if(p.endsWith('/portfolio_owner_ready'))return Response.json(mode!=='denied');
   throw Error('Unhandled fixture');
  });
  const first=await handler(request({op:'begin'}),cfg);
  const cookie=first.headers.get('set-cookie').split(';')[0];
  const {nonce}=await first.json();
  const finish=()=>handler(request({op:'finish',nonce:mode==='no-nonce'?'invalid':nonce,refresh:mode==='oversize'?'x'.repeat(7000):'fixture'},
   cookie+(mode==='stale-cookie'?'; sb-fixture-auth-token.0=dummy':''),
   mode==='foreign'?{origin:'https://foreign.invalid'}:mode==='wrong-site'?{'sec-fetch-site':'cross-site'}:{}),mode==='disabled'?null:cfg);
  const [a,b]=await Promise.all([finish(),finish()]);
  assert.equal(b.ok,false);assert.ok(rotations<=1);
  assert.equal(a.ok,mode==='success');
  if(a.ok){
   assert.equal(rotations,1);assert.deepEqual(await a.json(),{ok:true});
   assert.ok(a.headers.getSetCookie().some(s=>s.startsWith('sb-fixture-auth-token')&&s.includes('HttpOnly')&&s.includes('Secure')&&/SameSite=lax/i.test(s)));
  }else assert.ok(!a.headers.has('set-cookie'));
 });
}
