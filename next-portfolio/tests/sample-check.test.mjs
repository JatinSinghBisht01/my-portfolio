import test from 'node:test';
import assert from 'node:assert/strict';
import {sampleCheck} from '../app/admin/sample-check.ts';
import {readFileSync} from 'node:fs';
const initial={id:crypto.randomUUID(),kind:'project',data:{title:'TEST – uploads'},draft_id:'draft',is_visible:false,assets:[],revision:1,updated_at:'start'};
test('sample check refuses real, occupied, published, archived, visible or unsaved drafts before transport',async t=>{
 const requests=t.mock.method(globalThis,'fetch',async()=>{throw Error()});
 for(const patch of [{kind:'skill'},{data:{title:'real'}},{assets:[{}]},{published_id:'published'},{is_visible:true},{archived_at:'past'},{draft_id:null}]){
  await assert.rejects(sampleCheck({...initial,...patch},async()=>initial));
 }
 assert.equal(requests.mock.callCount(),0);
});
for(const kind of ['resume','profile','project','certificate'])test('sample check uses private routes and verifies '+kind,async t=>{
 let row={...initial,kind,data:{title:'TEST – uploads',label:'TEST – uploads',name:'TEST – uploads'}};
 const files=new Map();
 t.mock.method(globalThis,'fetch',async(url,opts)=>{
  if(url.startsWith('/upload-samples/'))return new Response(readFileSync('public'+url),{headers:{'content-type':['resume','certificate'].includes(kind)?'application/pdf':'image/png'}});
  assert.equal(url,'/admin/media/');assert.equal(opts.method,'POST');
  const h=opts.headers;
  if(h['x-asset'])return new Response(files.get(h['x-asset']));
  assert.equal(h['x-item'],initial.id);assert.equal(h['x-version'],row.updated_at);
  const id=crypto.randomUUID(),cover=h['x-slot']==='cover';
  files.set(id,opts.body);
  row={...row,revision:row.revision+1,updated_at:id,assets:[...row.assets.filter(a=>a.cover!==cover),{id,bytes:opts.body.size,cover,state:'validated'}]};
  return Response.json({saved:true});
 });
 await sampleCheck(row,async()=>row);
 assert.equal(files.size,kind==='project'?3:2);
});
