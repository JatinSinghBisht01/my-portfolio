// Isolated Cloud review adapter. Only called after the live server checks owner + MFA.
// No provider session, private files or real credentials are copied into the fixture.
import {PGlite} from "@electric-sql/pglite";
import {readFile} from "node:fs/promises";
export async function reviewDatabase(directory:string,owner:string){
 const db=new PGlite(directory);
 await db.waitReady;
 if(!(await db.query("select 1 from pg_namespace where nspname='portfolio'")).rows.length){
  await db.exec(`create role authenticated; create role anon;
   create schema auth;create table auth.users(id uuid primary key);
   create function auth.uid() returns uuid language sql as $$select current_setting('review.uid',true)::uuid$$;
   create function auth.jwt() returns jsonb language sql as $$select jsonb_build_object('aal',current_setting('review.aal',true))$$;`);
  await db.query("insert into auth.users values($1)",[owner]);
  await db.exec(await readFile("db/001-draft.sql","utf8"));
  await db.query("insert into portfolio.owner_identity(user_id) values($1)",[owner]);
  await db.exec(await readFile("tests/fixtures/isolated-studio.sql","utf8"));
 }
 return db;
}
export async function reviewQuery(db:PGlite,owner:string,values?:unknown[]){
 return db.transaction(async tx=>{
  await tx.query("select set_config('review.uid',$1,true),set_config('review.aal','aal2',true)",[owner]);
  await tx.exec("set local role authenticated");
  if(values)await tx.query("select public.studio_change($1,$2,$3,$4,$5)",values);
  return (await tx.query<{records:unknown[]}>("select public.studio_records() records")).rows[0].records;
 });
}
