import assert from 'node:assert/strict';
export async function lifecycle({db,script,rows,lookup,mutate,uid}){
 await db.exec(`reset role;create function storage.allow_only_operation(text) returns boolean language sql stable as $$select current_setting('test.op',true)=$1$$;
 grant usage on schema storage to anon,authenticated;`);
 await db.exec(await script('009-lifecycle'));
 const role=async name=>db.exec('reset role;set role '+name);
 const safety=async()=> (await rows('select public.studio_safety() r'))[0].r;
 await role('anon');await assert.rejects(safety(),/permission denied/);
 await role('authenticated');await db.exec("set test.aal='aal1'");await assert.rejects(safety(),/denied/);
 await db.exec("set test.aal='aal2';set test.uid='00000000-0000-4000-8000-000000000222'");await assert.rejects(safety(),/denied/);
 await db.exec("set test.uid='"+uid+"'");
 const edit=async(id,op,order=null)=>db.query('select public.studio_media_edit($1,$2,$3,$4)',[id,(await lookup(id)).updated_at,op,order]);
 const add=async(id,slot)=>{
  const mime=slot.includes('pdf')||slot==='resume'?'application/pdf':'image/webp';
  const t=(await db.query("select public.studio_stage($1,$2,$3,'alt',$4,$5,100,repeat('a',64)) t",[id,(await lookup(id)).updated_at,slot,crypto.randomUUID(),mime])).rows[0].t;
  await db.query("insert into storage.objects values('portfolio-private',$1,$2)",[t.key,JSON.stringify({mimetype:mime,size:100})]);
  await db.query('select public.studio_attach($1)',[t.id]);
  return t.id;
 };
 const copy=async id=>{
  const files=(await lookup(id)).assets;
  for(const f of files)await db.query("insert into storage.objects select 'portfolio-private',$1,$2 where not exists(select from storage.objects where name=$1)",['delivery/'+f.id,JSON.stringify({size:f.bytes,mimetype:f.mime})]);
 };
 const canRead=async(asset,expected)=>{
  await role('anon');
  const path="name='delivery/"+asset+"'";
  await db.exec("set test.op='storage.object.list'");
  assert.equal((await rows('select * from storage.objects where '+path)).length,0);
  await db.exec("set test.op='storage.object.get_authenticated'");
  assert.equal((await rows('select * from storage.objects where '+path)).length,expected?1:0);
  assert.equal(!!(await rows("select public.portfolio_asset('"+asset+"') x"))[0].x,expected);
  await role('authenticated');
 };
 for(const [k,payload,slot] of [['certificate',{title:'Test',issuer:'Test'},'certificate_pdf'],['project',{title:'Test',summary:'Test'},'cover'],['profile',{name:'Test',headline:'Test',short_bio:'Test',bio:'Test'},'portrait'],['resume',{label:'Test',version:'1'},'resume']]){
  const existing=(await rows('select public.studio_records() r'))[0].r.find(x=>x.kind===k);
  const id=await mutate('save',k,['profile','resume'].includes(k)?existing.id:null,payload);
  const a=await add(id,slot);
  if(k==='project'){
   const x=await add(id,'gallery'),y=await add(id,'gallery');
   await assert.rejects(edit(id,'order',[x,x]),/invalid order/);
   await edit(id,'order',[y,x]);
   assert.deepEqual((await lookup(id)).assets.map(z=>z.id),[a,y,x]);
  }
  await assert.rejects(mutate('publish',k,id),/delivery missing/);
  await copy(id);await canRead(a,false);
  await mutate('publish',k,id);await mutate('show',k,id);await canRead(a,true);
  await mutate('save',k,id,payload);
  const b=await add(id,k==='certificate'?'certificate':slot);
  await copy(id);await canRead(b,false);await canRead(a,true);
  await mutate('publish',k,id);await canRead(a,false);await canRead(b,true);
  await edit(id,'rollback');assert.equal((await lookup(id)).assets[0].id,a);
  await canRead(b,true);await canRead(a,false);
  await assert.rejects(edit(id,'rollback'),/invalid operation/);
  await mutate('publish',k,id);await canRead(a,true);await canRead(b,false);
  await mutate('archive',k,id);await canRead(a,false);await mutate('restore',k,id);
  await mutate('hide',k,id);await canRead(a,false);
  await db.exec("reset role;update portfolio.media_history set until_at=now()-interval '1 day';set role authenticated");
  await assert.rejects(edit(id,'rollback'),/no rows/);
 }
 assert.equal((await safety()).private,true);
 assert.equal((await safety()).orphans.length,0);
 await db.exec("reset role;update portfolio.media set expires_at=now()-interval '2 days';set role authenticated");
 const candidates=(await safety()).orphans;
 assert.ok(candidates.length>0);
 const count=(await rows("select count(*) n from storage.objects"))[0].n;
 const deleted=await rows('delete from storage.objects returning name');
 assert.equal(deleted.length,candidates.length);
 assert.equal(Number(count)-deleted.length,Number((await rows('select count(*) n from storage.objects'))[0].n));
 assert.equal((await safety()).orphans.length,0);
}
