import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createClient} from '@supabase/supabase-js';
import ts from 'typescript';
import * as media from '../lib/media.ts';
import * as access from '../lib/access.ts';

// Only the isolated PGlite database and in-memory Storage emulator are reachable.
export async function roundtrip({db,uid,lookup,mutate,id,slot,kind,data}){
 const store=new Map(),origin='https://fixture.invalid';
 const client=createClient(origin,'fixture',{auth:{persistSession:false},global:{fetch:async(url,init)=>{
  const path=new URL(url).pathname;
  assert.equal(new URL(url).origin,origin);
  if(path.includes('/rpc/')){
   const n=path.split('/').at(-1);
   if(n==='portfolio_owner_identity'||n==='portfolio_owner_ready')return Response.json(true);
   const args=JSON.parse(init.body);
   const cols=n==='studio_stage'?['item_id','expected','purpose','caption_text','request_key','mime_type','file_bytes','digest_hex']:['asset'];
   assert.ok(['studio_stage','studio_file','studio_attach'].includes(n));
   const sql='select public.'+n+'('+cols.map((c,i)=>c+'=> $'+(i+1)).join(',')+') result';
   return Response.json((await db.query(sql,cols.map(k=>args[k]))).rows[0].result);
  }
  const key=path.split('/portfolio-private/')[1];
  assert.ok(key?.startsWith('private/'+uid+'/'));
  if(init.method==='POST'){
   const h=new Headers(init.headers);
   assert.equal(h.get('x-upsert'),'false');assert.ok(!store.has(key));
   const buf=Buffer.from(init.body);
   await db.query("insert into storage.objects values('portfolio-private',$1,$2)",[key,JSON.stringify({size:buf.length,mimetype:h.get('content-type')})]);
   store.set(key,buf);return Response.json({Key:key});
  }
  assert.ok(store.has(key));return new Response(store.get(key));
 }}});
 const user={id:uid,factors:[{status:'verified',factor_type:'totp'}]};
 const auth={getClaims:async()=>({data:{claims:{sub:uid,role:'authenticated',session_id:'fixture',aal:'aal2',exp:Date.now()/1000+60}}}),getUser:async()=>({data:{user}})};
 const ctx={env:{url:'https://txfxuzmevqomjwracmof.supabase.co',origin,id:uid},client:{auth,rpc:client.rpc.bind(client),storage:client.storage}};
 const deps={'../../../lib/access':access,'../../../lib/media':media,'../../../lib/server':{session:async()=>ctx}};
 const code=ts.transpileModule(readFileSync('app/admin/media/route.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const api={};new Function('exports','require',code)(api,k=>deps[k]);
 const send=(headers,body)=>api.POST(new Request(origin+'/admin/media/',{method:'POST',headers:{origin,...headers},body}));
 const pdf=slot==='resume',mime=pdf?'application/pdf':'image/png';
 const submit=async(bytes,purpose=slot)=>send({'x-item':id,'x-slot':purpose,'x-version':(await lookup(id)).updated_at,'x-request-id':crypto.randomUUID(),'x-caption':'Synthetic','content-type':mime},bytes);
 const read=async asset=>{
  const r=await send({'x-asset':asset});assert.equal(r.status,200);
  return media.hash(Buffer.from(await r.arrayBuffer()));
 };
 const file=label=>readFileSync('tests/fixtures/media/'+label+(pdf?'.pdf':'.png'));
 await mutate('save',kind,id,data);
 assert.equal((await submit(file('A'))).status,200);
 const a=(await lookup(id)).assets[0].id;
 const digest=await read(a);
 await mutate('publish',kind,id);
 const previous=(await lookup(id)).published_id;
 await mutate('save',kind,id,data);
 for(const bad of [Buffer.from('not a document'),Buffer.alloc((pdf?10000000:5000000)+1)]){
  assert.ok([400,413].includes((await submit(bad)).status));
  assert.equal((await lookup(id)).assets[0].id,a);assert.equal(await read(a),digest);
 }
 if(kind==='project'){
  const prior=(await lookup(id)).assets;
  assert.equal((await submit(file('A'),'gallery')).status,200);
  const after=(await lookup(id)).assets;assert.equal(after.length,prior.length+1);
  assert.equal(await read(after.at(-1).id),digest);
 }
 const gallery=(await lookup(id)).assets.slice(1);
 assert.equal((await submit(file('B'))).status,200);
 const b=await lookup(id);
 assert.equal(b.published_id,previous);assert.deepEqual(b.assets.slice(1),gallery);
 assert.notEqual(b.assets[0].id,a);assert.notEqual(await read(b.assets[0].id),digest);
 assert.equal(await read(a),digest);
 await mutate('publish',kind,id);
 assert.equal((await send({'x-asset':a})).status,404);
 assert.equal(store.size,kind==='project'?3:2);
}
