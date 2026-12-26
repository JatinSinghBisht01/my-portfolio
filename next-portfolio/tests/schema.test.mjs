import {PGlite} from '@electric-sql/pglite';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import assert from 'node:assert/strict';

test('unapplied DDL on ephemeral PostgreSQL with stub identity',async t=>{
 const db=new PGlite();
 const query=async(sql,args=[]) => (await db.query(sql,args)).rows;
 const one=async(sql,args) => (await query(sql,args))[0]?.id;
 const fails=(sql,args,pattern)=>assert.rejects(query(sql,args),pattern);
 try {
 await db.exec(`
 create role anon; create role authenticated;
 create schema auth;
 create table auth.users(id uuid primary key);
 create function auth.uid() returns uuid language sql as
 $$ select nullif(current_setting('test.uid',true),'')::uuid $$;
 create function auth.jwt() returns jsonb language sql as
 $$ select jsonb_build_object('aal',current_setting('test.aal',true)) $$;
 insert into auth.users values ('00000000-0000-0000-0000-000000000001');
 `);
 await db.exec(await readFile(new URL('../db/001-draft.sql',import.meta.url),'utf8'));
 await db.exec('set search_path=portfolio,pg_catalog; insert into owner_identity(user_id) select id from auth.users;');
 const entry=(kind)=>one('insert into entry(kind) values($1) returning id',[kind]);
 const rev=(id,v)=>one('insert into revision(entry_id,kind,version) select id,kind,$2 from entry where id=$1 returning id',[id,v]);
 const project=await entry('project'),other=await entry('project'),a=await rev(project,1),b=await rev(project,2);
 const publish=(id,r)=>query('update entry set is_visible=true,published_id=$2,draft_id=null where id=$1',[id,r]);
 const media=(name,mime,size)=>one(`insert into media(request_id,object_key,mime,bytes,sha256)
 values(gen_random_uuid(),$1,$2,$3,repeat('a',64)) returning id`,['private/test/'+name,mime,size]);
 await t.test('typed snapshots, cross-entry references and private edits',async()=>{
  await assert.rejects(publish(project,a),/missing typed/);
  await query("insert into project(revision_id,title,summary) values($1,'First','A'),($2,'Second','B')",[a,b]);
  await assert.rejects(publish(other,a),/foreign key/);
  await publish(project,a);
  await query('update entry set draft_id=$2 where id=$1',[project,b]);
  assert.equal(await one('select published_id as id from live_entries'),a);
  await fails('update entry set draft_id=published_id where id=$1',[project],/check constraint/);
  await fails("insert into skill(revision_id,name,category) values($1,'X','Tools')",[a],/foreign key/);
 });
 await t.test('hide, order, archive and restore leave revision pointers intact',async()=>{
  await query('update entry set display_order=8,is_visible=false where id=$1',[project]);
  assert.equal((await query('select * from live_entries')).length,0);
  await query('update entry set is_visible=true, archived_at=now() where id=$1',[project]);
  assert.equal((await query('select * from live_entries')).length,0);
  await query('update entry set archived_at=null where id=$1',[project]);
  assert.equal((await query('select * from live_entries'))[0].display_order,8);
 });
 const first=await media('one.pdf','application/pdf',999),second=await media('two.pdf','application/pdf',1000);
 const slot=await entry('resume'),v1=await rev(slot,1),v2=await rev(slot,2);
 await t.test('singleton, size limits and cover uniqueness',async()=>{
  await assert.rejects(entry('resume'),/duplicate/);
  await assert.rejects(media('bad.jpg','image/jpeg',5000001),/check constraint/);
  await assert.rejects(media('bad.pdf','application/pdf',10000001),/check constraint/);
  const cover=await media('one.jpg','image/jpeg',500);
  await query("insert into project_image values($1,$2,'Alt',0,true)",[b,cover]);
  await fails("insert into project_image values($1,$2,'Other',1,true)",[b,first],/duplicate/);
  await assert.rejects(publish(project,b),/unreleased/);
 });
 await t.test('failed switch preserves active PDF, successful switch and rollback',async()=>{
  await query("insert into resume values($1,default,'CV','1',current_date,$2),($3,default,'CV','2',current_date,$4)",[v1,first,v2,second]);
  const release=id=>query("update media set state='released' where id=$1",[id]);
  await release(first); await publish(slot,v1);
  await assert.rejects(publish(slot,v2),/unreleased/);
  assert.equal(await one('select id from released_files'),first);
  await fails("update media set state='retired',expires_at=now() where id=$1",[first],/still published/);
  await release(second);await publish(slot,v2);
  assert.deepEqual(await query('select id from released_files'),[{id:second}]);
  await publish(slot,v1);
  assert.equal(await one('select id from released_files'),first);
  await fails('delete from media where id=$1',[second],/foreign key/);
 });
 await t.test('public projection and RLS distinguish anon, other user, owner and MFA',async()=>{
  await db.exec('set role anon');
  assert.equal((await query('select * from live_entries')).length,2);
  await fails('select * from revision',[],/permission denied/);
  await db.exec("reset role; set test.uid='00000000-0000-0000-0000-000000000002'; set test.aal='aal2'; set role authenticated");
  assert.equal((await query('select * from revision')).length,0);
  await db.exec("set test.uid='00000000-0000-0000-0000-000000000001'; set test.aal='aal1'");
  assert.equal((await query('select * from revision')).length,0);
  await db.exec("set test.aal='aal2'");
  assert.equal((await query('select * from revision')).length,4);
  await fails('delete from entry',[],/permission denied/);
  await fails('select * from owner_identity',[],/permission denied/);
 });
 } finally {await db.close()}
});
