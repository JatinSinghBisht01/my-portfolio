import {PGlite} from '@electric-sql/pglite';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import assert from 'node:assert/strict';

test('005 incremental on 001 plus owner helpers only',async()=>{
 const db=new PGlite();
 const script=name=>readFile(new URL('../db/'+name+'.sql',import.meta.url),'utf8');
 const uid='00000000-0000-4000-8000-000000000111';
 const key='private/'+uid+'/'+uid+'.jpg';
 const rows=async sql=>(await db.query(sql)).rows;
 try {
 await db.exec(`
 create role authenticated; create role anon;
 create schema auth; create schema storage;
 create table auth.users(id uuid primary key,email_confirmed_at timestamptz,is_anonymous boolean,deleted_at timestamptz);
 create table auth.sessions(id uuid,user_id uuid,not_after timestamptz);
 create table auth.mfa_factors(user_id uuid,status text,factor_type text);
 create function auth.uid() returns uuid language sql as
 $$select current_setting('test.uid',true)::uuid$$;
 create function auth.jwt() returns jsonb language sql as
 $$select jsonb_build_object('role','authenticated','aal',current_setting('test.aal',true),'session_id','${uid}')$$;
 create table storage.buckets(id text,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
 create table storage.objects(bucket_id text,name text);
 alter table storage.objects enable row level security;
 grant usage on schema auth,storage to authenticated,anon;
 grant select,insert,delete,update on storage.objects to authenticated,anon;
 insert into auth.users values('${uid}',now(),false,null);
 insert into auth.sessions values('${uid}','${uid}',null);
 insert into auth.mfa_factors values('${uid}','verified','totp');`);
 await db.exec(await script('001-draft'));
 const full=await script('002-owner');
 await db.exec(full.slice(full.indexOf("create function public.portfolio_owner_identity"),full.indexOf("-- Fixed projection"))+
 "grant usage on schema portfolio to authenticated; grant execute on function public.portfolio_owner_identity(),public.portfolio_owner_ready(),portfolio.is_owner() to authenticated; revoke execute on function public.portfolio_owner_identity(),public.portfolio_owner_ready(),portfolio.is_owner() from public,anon;");
 await db.exec((await script('003-bind-owner')).replace('REPLACE_WITH_CONFIRMED_AUTH_USER_UUID',uid));
 const patch=await script('005-storage-only');
 await db.exec(patch);
 assert.deepEqual(await rows('select public,file_size_limit from storage.buckets'),[{public:false,file_size_limit:10000000}]);
 await assert.rejects(db.exec(patch),/Existing bucket/);
 await db.exec('rollback');
 const insert="insert into storage.objects values('portfolio-private','"+key+"')";
 await db.exec(`insert into portfolio.media(request_id,object_key,mime,bytes,sha256,expires_at)
 values(gen_random_uuid(),'${key}','image/jpeg',100,repeat('a',64),now()+interval '1 hour');
 set role anon`);

 await assert.rejects(rows('select public.portfolio_owner_ready()'),/permission denied/);
 await assert.rejects(rows(insert),/row-level security/);
 await db.exec(`reset role; set test.uid='${uid}';set test.aal='aal1';set role authenticated`);
 const gate=()=>rows('select public.portfolio_owner_identity() as identity_ok,public.portfolio_owner_ready() as ready');
 assert.deepEqual(await gate(),[{identity_ok:true,ready:false}]);
 await assert.rejects(rows(insert),/row-level security/);
 await db.exec("set test.aal='aal2'");
 assert.deepEqual(await gate(),[{identity_ok:true,ready:true}]);
 await assert.rejects(rows(insert.replace('portfolio-private','other')),/row-level security/);
 await db.exec("reset role;update portfolio.media set expires_at=now()-interval '1 hour';set role authenticated");
 await assert.rejects(rows(insert),/row-level security/);
 await db.exec("reset role;update portfolio.media set expires_at=now()+interval '1 hour';set role authenticated");
 await rows(insert);
 assert.deepEqual(await rows("update storage.objects set name='bad' returning *"),[]);
 assert.equal((await rows('select * from storage.objects')).length,1);
 await assert.rejects(rows(insert.replace('.jpg','.pdf')),/row-level security/);
 assert.deepEqual(await rows('delete from storage.objects returning *'),[]);
 await db.exec("set test.uid='00000000-0000-4000-8000-000000000222'");
 assert.deepEqual(await gate(),[{identity_ok:false,ready:false}]);
 assert.deepEqual(await rows('select * from storage.objects'),[]);
 await db.exec(`reset role;delete from auth.sessions;set test.uid='${uid}';set role authenticated`);
 assert.deepEqual(await gate(),[{identity_ok:false,ready:false}]);
 await db.exec('reset role');
 } finally {await db.close()}
});
