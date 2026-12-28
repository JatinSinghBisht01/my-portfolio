import {test} from 'node:test';
import assert from 'node:assert/strict';
import {reviewDatabase,reviewQuery} from './fixtures/review-db.ts';
import {parse,icons,iconFile} from '../lib/studio-fields.ts';
const owner=crypto.randomUUID();
test('typed editor payloads reject unexpected fields and canonicalize icons',()=>{
 assert.throws(()=>parse('project',{title:'x',summary:'s',id:'other'}));
 assert.throws(()=>parse('project',{title:'x',summary:'s',repo:'http://bad.invalid'}));
 for(const [name,icon] of [['ReactJS','React'],['Node','Node.js'],['Postgres','PostgreSQL'],['Unlisted','Generic']])
  assert.equal(parse('skill',{name,category:'Tools'}).icon,icon);
});
test('owner revisions, independent order and visibility, atomic publishing and denials',async()=>{
 const db=await reviewDatabase('memory://',owner);
 try{
 const list=()=>reviewQuery(db,owner);
 const change=async(op,k,e,data={})=>reviewQuery(db,owner,[op,k,e?.id??null,e?.updated_at??null,JSON.stringify(data)]);
 await assert.rejects(reviewQuery(db,crypto.randomUUID()),/denied/);
 await assert.rejects(db.exec("set role anon;select public.studio_records()"),/permission denied/);
 await db.exec("reset role");
 await assert.rejects(db.exec("set role anon;select public.studio_change('save','project',null,null,'{}')"),/permission denied/);
 await db.exec("reset role");
 await assert.rejects(change('save','project',null,{title:'x',summary:'y',id:'test'}),/unknown field/);
 assert.equal((await list()).length,0);
 const project={title:'First',summary:'Example'};
 let [r]=await change('save','project',null,project);
 const old=r;
 [r]=await change('publish','project',r);
 const published=r.published_id;
 await assert.rejects(change('save','project',old,project),/stale/);
 [r]=await change('show','project',r);
 [r]=await change('save','project',r,{...project,title:'Private'});
 assert.equal(r.published_id,published); assert.equal(r.revision,2);
 assert.equal((await db.query('select title from portfolio.project where revision_id=$1',[published])).rows[0].title,'First');
 [r]=await change('order','project',r,{position:12});
 assert.equal(r.display_order,12);assert.ok(r.is_visible&&r.draft_id);
 [r]=await change('archive','project',r);assert.ok(r.archived_at);
 [r]=await change('restore','project',r);assert.ok(!r.archived_at&&r.is_visible);
 [r]=await change('hide','project',r);assert.ok(!r.is_visible&&r.draft_id);
 for(const [k,d] of Object.entries({profile:{name:'Name',headline:'Headline',short_bio:'Short',bio:'Full'},experience:{company:'Org',role:'Role',starts:'2024-01-01'},certificate:{title:'Title',issuer:'Issuer'},education:{institution:'School',qualification:'Degree'},skill:{name:'ReactJS',category:'Frontend'},resume:{label:'Draft',version:'v1'}})){
  const record=(await change('save',k,null,parse(k,d))).find(row=>row.kind===k);
  if(k==='resume')await assert.rejects(change('publish',k,record),/PDF required/);
  else await change('publish',k,record);
 }
 assert.equal((await list()).length,7);
 }finally{await db.close()}
});
test('catalogue uses bundled assets only, aliases and explicit overrides',async()=>{
 const {readFile}=await import('node:fs/promises');
 for(const i of icons.slice(1)){
  const svg=await readFile('public'+iconFile(i),'utf8');
  assert.doesNotMatch(svg,/<script|href=|foreignObject|onload=/i);
 }
 assert.equal(iconFile('https://example.invalid/evil.svg'),null);
 for(const alias of ['Node.js','nodejs','Node']) assert.equal(parse('skill',{name:alias,category:'Backend'}).icon,'Node.js');
 assert.equal(parse('skill',{name:'React Native',category:'Frontend',override_icon:'Git'}).override_icon,'Git');
 assert.throws(()=>parse('skill',{name:'X',category:'Tools',override_icon:'https://invalid.example'}));
 const id=crypto.randomUUID(),input={title:'X',summary:'Y'};
 assert.deepEqual(parse('project',{...input,skills:[id,id]}).skills,[id]);
 assert.throws(()=>parse('project',{...input,skills:['bogus']}));
});
