import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {hash,prepare} from '../lib/media.ts';
import {stageDelivery,publicFile} from '../lib/delivery.ts';
for(const [slot,ext,mime] of [['certificate','png','image/png'],['certificate_pdf','pdf','application/pdf']]){
 test(slot+' validates bytes and refuses mismatched evidence',async()=>{
  const file=readFileSync('tests/fixtures/media/A.'+ext);
  const result=await prepare(file,mime,slot);
  assert.equal(result.mime,ext==='pdf'?mime:'image/webp');
  await assert.rejects(prepare(Buffer.from('invalid'),mime,slot));
  await assert.rejects(prepare(Buffer.alloc(10000001),mime,slot));
 });
 test(slot+' delivery checks visibility twice, serves only verified bytes and never overwrites',async()=>{
  const {bytes,mime:type}=await prepare(readFileSync('tests/fixtures/media/A.'+ext),mime,slot);
  const id=crypto.randomUUID(),owner=crypto.randomUUID(),asset=crypto.randomUUID(),key='private/'+owner+'/test';
  const store=new Map([[key,bytes]]);
  let visible=false,hideOnRead=false,writes=0;
  const client={rpc:async n=>{
   if(n==='studio_records')return {data:[{id,draft_id:'test',updated_at:'now',assets:[{id:asset}]}]};
   if(n==='studio_file')return {data:{hash:hash(bytes),key,mime:type}};
   assert.equal(n,'portfolio_asset');
   return {data:visible?{digest:hash(bytes),mime:type,bytes:bytes.length}:null};
  },storage:{from:bucket=>{
   assert.equal(bucket,'portfolio-private');
   return {upload:async(path,buf,opts)=>{
    assert.equal(opts.upsert,false);assert.equal(path,'delivery/'+asset);
    assert.ok(!store.has(path));store.set(path,buf);writes++;return {};
   },download:async path=>{
    if(hideOnRead)visible=false;
    return {data:store.has(path)?new Blob([store.get(path)]):null};
   }};
  }}};
  const stage=()=>stageDelivery(client,owner,id,'now');
  await stage();await stage();assert.equal(writes,1);
  assert.equal((await publicFile(client,asset)).status,404);
  visible=true;
  const response=await publicFile(client,asset);
  assert.equal(response.status,200);assert.equal(response.headers.get('content-type'),type);
  assert.match(response.headers.get('cache-control'),/no-store/);
  assert.ok(!JSON.stringify([...response.headers]).includes(owner));
  assert.equal(hash(Buffer.from(await response.arrayBuffer())),hash(bytes));
  hideOnRead=true;assert.equal((await publicFile(client,asset)).status,404);
  hideOnRead=false;visible=true;
  store.set('delivery/'+asset,Buffer.alloc(bytes.length));
  await assert.rejects(stage());assert.equal((await publicFile(client,asset)).status,404);
  assert.equal((await publicFile(client,'../secret')).status,404);
 });
}
