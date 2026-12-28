import {roundtrip} from "./upload-roundtrip.mjs";
import assert from 'node:assert/strict';
export async function mediaChecks({db,rows,script,mutate,lookup,uid}){
 await db.exec("reset role;alter table storage.objects add column metadata jsonb");
 await db.exec(await script('008-media'));
 const attempt="select public.studio_stage(null,null,null,null,null,null,null,null)";
 await db.exec('set role anon');await assert.rejects(rows(attempt),/permission denied/);
 await db.exec("reset role;set test.aal='aal1';set role authenticated");await assert.rejects(rows(attempt),/denied/);
 await db.exec("set test.aal='aal2';set test.uid='00000000-0000-4000-8000-000000000223'");await assert.rejects(rows(attempt),/denied/);
 await db.exec("set test.uid='"+uid+"'");
 const stage=async(id,purpose,req=crypto.randomUUID())=>(await db.query("select public.studio_stage($1,$2,$3,'TEST',$4,$5,123,repeat('a',64)) as ticket",[id,(await lookup(id)).updated_at,purpose,req,purpose==='resume'?'application/pdf':'image/webp'])).rows[0].ticket;
 const put=async(t,size=123)=>db.query("insert into storage.objects values('portfolio-private',$1,$2)",[t.key,JSON.stringify({size,mimetype:t.key.endsWith('.pdf')?'application/pdf':'image/webp'})]);
 const attach=async t=>(await db.query('select public.studio_attach($1) as rev',[t.id])).rows[0].rev;
 for(const [kind,slot,data] of [['profile','portrait',{name:'TEST',headline:'Test',short_bio:'Test',bio:'Test'}],['resume','resume',{label:'Test',version:'v1'}],['project','cover',{title:'Test',summary:'Test'}]]){
  const id=await mutate('save',kind,null,data);
  const req=crypto.randomUUID(),t=await stage(id,slot,req);
  assert.deepEqual(await stage(id,slot,req),t);
  await assert.rejects(attach(t),/missing/);
  await put(t);const rev=await attach(t);assert.equal(await attach(t),rev);
  assert.equal((await lookup(id)).assets[0].state,'validated');
  await mutate('publish',kind,id);await mutate('show',kind,id);
  assert.equal((await lookup(id)).assets[0].state,'released');
  await mutate('save',kind,id,data);
  const bad=await stage(id,slot);await put(bad,42);await assert.rejects(attach(bad),/mismatched/);
  const lost=await stage(id,slot);await put(lost);await mutate('save',kind,id,data);
  await assert.rejects(attach(lost),/stale/);
  const next=await stage(id,slot);assert.notEqual(next.key,t.key);await put(next);await attach(next);
  assert.equal((await lookup(id)).published_id,rev);
  if(kind==='project'){
   const gallery=await stage(id,'gallery');await put(gallery);await attach(gallery);
   assert.deepEqual((await lookup(id)).assets.map(a=>a.id),[next.id,gallery.id]);
  }
  await db.exec("reset role;update storage.objects set metadata='{}' where name='"+next.key+"';set role authenticated");
  await assert.rejects(mutate('publish',kind,id),/missing file/);
  assert.equal((await lookup(id)).published_id,rev);
  await db.exec("reset role;update storage.objects set metadata=jsonb_build_object('size',123,'mimetype','"+(kind==='resume'?'application/pdf':'image/webp')+"') where name='"+next.key+"';set role authenticated");
  await mutate('publish',kind,id);
  await db.exec("reset role");
  assert.equal((await rows("select * from portfolio.released_files where id='"+t.id+"'")).length,0);
  await db.exec("set role authenticated");
  await db.exec("reset role");
  assert.equal((await rows("select * from portfolio.released_files where id='"+next.id+"'")).length,1);
  await db.exec("set role authenticated");
  await mutate('hide',kind,id);
  await roundtrip({db,uid,lookup,mutate,id,slot,kind,data});
  await db.exec("reset role");
  assert.equal((await rows("select * from portfolio.released_files where id='"+next.id+"'")).length,0);
  await db.exec("set role authenticated");
 }
}
