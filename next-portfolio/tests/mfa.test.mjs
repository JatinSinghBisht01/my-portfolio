import test from 'node:test';
import assert from 'node:assert/strict';
import {createServerClient} from '@supabase/ssr';
import {checkTotp} from '../lib/mfa.ts';
for(const [stage,code,status,kind] of [
 ['challenge','over_request_rate_limit',429,'LIMIT'],
 ['challenge','mfa_factor_not_found',404,'FACTOR'],
 ['challenge','session_expired',401,'SESSION'],
 ['verify','mfa_ip_address_mismatch',422,'IP'],
 ['verify','mfa_challenge_expired',422,'EXPIRED'],
 ['verify','mfa_verification_failed',422,'CODE'],
 ['verify','mfa_verification_rejected',403,'REJECTED'],
 ['verify','unknown',502,'SERVICE'],
 ['challenge','offline',0,'NETWORK'],
 ['success','',200,'']
])test('SSR MFA '+stage+' '+kind,async()=>{
 let writes=0,valid=true;
 const calls=[];
 const client=createServerClient('https://fixture.invalid','test',{
  cookies:{getAll:()=>[],setAll:async items=>{writes+=items.length}},
  global:{fetch:async(url,init)=>{
   const op=String(url).split('/').at(-1);
   calls.push(op);
   valid &&= String(url).endsWith('/factors/fixture/'+op);
   if(op==='verify')valid &&= JSON.parse(init.body).challenge_id==='example';
   if(op===stage){
    if(!status)throw new TypeError('offline');
    return Response.json({code,error_code:code,message:'private fixture'},{status,headers:{'X-Supabase-Api-Version':'2024-01-01'}});
   }
   return Response.json(op==='challenge'?{id:'example',type:'totp',expires_at:Date.now()/1000+60}:{access_token:'fixture',refresh_token:'fixture',expires_in:3600,user:{id:'fixture'}});
  }}
 });
 const result=await checkTotp(client.auth.mfa,'fixture','000000');
 assert.equal(valid,true);
 assert.deepEqual(calls,stage==='challenge'?['challenge']:['challenge','verify']);
 if(kind){
  assert.ok(result.message.includes('MFA-'+stage.toUpperCase()+'-'+kind),result.message);
  assert.doesNotMatch(result.message,/private fixture|000000/);
  assert.equal(writes,0);
 }else{assert.equal(result,null);assert.ok(writes>0)}
});

import {createServer} from 'node:http';
import {verificationTransport} from '../lib/mfa-transport.ts';
test('one connection per MFA pair, mismatch stops without retry or session write',async t=>{
 const sockets=[],calls=[];
 let writes=0;
 const server=createServer((req,res)=>{
  sockets.push(req.socket);
  calls.push(req.url.split('/').at(-1));
  req.resume();
  const challenge=calls.at(-1)==='challenge';
  res.writeHead(challenge?200:422,{'Content-Type':'application/json','X-Supabase-Api-Version':'2024-01-01'});
  res.end(JSON.stringify(challenge?{id:'example',type:'totp'}:{code:'mfa_ip_address_mismatch',message:'private fixture'}));
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 t.after(()=>server.close());
 const origin='http://127.0.0.1:'+server.address().port;
 for(let i=0;i<2;i++){
  const transport=verificationTransport();
  try{
   const client=createServerClient(origin,'fixture',{cookies:{getAll:()=>[],setAll:()=>{writes++}},
    global:{fetch:(url,init)=>transport.post(url,init)}});
   const result=await checkTotp(client.auth.mfa,'fixture','000000');
   assert.equal(result?.stop,true);
   assert.match(result.message,/Stop here.*\[MFA-VERIFY-IP-422\]$/);
   assert.ok(result.message.length<150);
   assert.doesNotMatch(result.message,/private fixture|000000/);
  }finally{await transport.close()}
 }
 assert.deepEqual(calls,['challenge','verify','challenge','verify']);
 assert.ok(sockets[0]===sockets[1] && sockets[2]===sockets[3] && sockets[0]!==sockets[2]);
 assert.equal(writes,0);
});
