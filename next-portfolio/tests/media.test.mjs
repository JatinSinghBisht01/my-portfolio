import {test} from 'node:test';
import assert from 'node:assert/strict';
import {prepare,upload,hash} from '../lib/media.ts';
import {createClient} from '@supabase/supabase-js';
import {PDFDocument} from 'pdf-lib';
import sharp from 'sharp';
import ts from 'typescript';
import {readFileSync} from 'node:fs';
import * as media from '../lib/media.ts';
import * as access from '../lib/access.ts';
const sample=(width=1700)=>sharp({create:{width,height:10,channels:3,background:'#bb6633'}});
test('still images are re-encoded without EXIF and bounded by slot',async()=>{
 for(const format of ['jpeg','png','webp']){
  const raw=await sample().withMetadata().toFormat(format).toBuffer();
  assert.ok((await sharp(raw).metadata()).exif);
  const file=await prepare(raw,'image/'+format,'portrait');
  const m=await sharp(file.bytes).metadata();
  assert.equal(m.width,1200);assert.equal(m.format,'webp');assert.equal(m.exif,undefined);
 }
 for(const raw of [Buffer.from('<svg/>'),Buffer.alloc(5000001),await sample(8193).png().toBuffer(),await sample().jpeg().toBuffer()])await assert.rejects(prepare(raw,'image/png','gallery'));
});
test('PDF sanity, active actions, wrong types and sizes',async()=>{
 const doc=await PDFDocument.create();doc.addPage();
 const file=Buffer.from(await doc.save());
 assert.equal((await prepare(file,'application/pdf','resume')).bytes,file);
 doc.addJavaScript('test','void 0');
 for(const raw of [Buffer.from(await doc.save()),file.subarray(0,-20),Buffer.alloc(10000001),Buffer.from('invalid')])await assert.rejects(prepare(raw,'application/pdf','resume'));
 await assert.rejects(prepare(file,'image/jpeg','resume'));
});
for(const mode of ['ok','storage','corrupt','attach','duplicate'])test('Supabase SDK simulated upload '+mode,async()=>{
 const owner=crypto.randomUUID(),file=await prepare(await sample().png().toBuffer(),'image/png','cover');
 const key='private/'+owner+'/'+crypto.randomUUID()+'.webp',calls=[];
 const client=createClient('https://fixture.invalid','fixture',{auth:{persistSession:false},global:{fetch:async(url,init)=>{
  const path=new URL(url).pathname;
  if(path.endsWith('/studio_stage')){
   calls.push('stage');assert.equal(JSON.parse(init.body).digest_hex,hash(file.bytes));return Response.json({key,id:owner});
  }
  if(path.endsWith('/studio_attach')){
   calls.push('attach');return mode==='attach'?Response.json({message:'stale'},{status:409}):Response.json(owner);
  }
  assert.ok(path.endsWith('/portfolio-private/'+key));
  if(init.method==='POST'){
   calls.push('put');assert.equal(new Headers(init.headers).get('x-upsert'),'false');
   if(mode==='storage'||mode==='duplicate')return Response.json({message:'unavailable',statusCode:mode==='duplicate'?'409':'403',error:'unavailable'},{status:mode==='duplicate'?409:403});
   return Response.json({Key:key});
  }
  calls.push('read');return new Response(mode==='corrupt'?'bad':file.bytes);
 }}});
 const run=()=>upload(client,owner,{request_key:crypto.randomUUID()},file);
 if(['ok','duplicate'].includes(mode))await run();else await assert.rejects(run());
 assert.deepEqual(calls,['stage','put','read','attach'].slice(0,mode==='storage'?2:mode==='corrupt'?3:4));
});
test('upload rejects foreign origin, missing session, wrong owner and AAL1 before storage',async()=>{
 const code=ts.transpileModule(readFileSync('app/admin/media/route.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const api={},origin='https://fixture.invalid',user={id:'owner',factors:[{status:'verified',factor_type:'totp'}]};
 let enabled=false,aal='aal1',sub='owner';
 const client={auth:{getClaims:async()=>({data:{claims:{aal,sub,session_id:'fixture',role:'authenticated',exp:Date.now()/1000+30}}}),getUser:async()=>({data:{user}})},rpc:async name=>{assert.ok(name.startsWith('portfolio_owner_'));return {data:true}}};
 const deps={'../../../lib/access':access,'../../../lib/media':media,'../../../lib/server':{session:async()=>enabled?{env:{id:'owner',origin,url:'https://txfxuzmevqomjwracmof.supabase.co'},client}:null}};
 new Function('exports','require',code)(api,k=>deps[k]);
 const run=async value=>(await api.POST(new Request(origin,{method:'POST',headers:{origin:value}}))).status;
 assert.equal(await run(origin),403);enabled=true;assert.equal(await run(origin),403);
 aal='aal2';assert.equal(await run('https://other.invalid'),403);sub='other';assert.equal(await run(origin),403);
});
