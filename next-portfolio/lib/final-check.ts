import type {SupabaseClient} from "@supabase/supabase-js";
import type {Row} from "./studio-fields";
import {readFile} from "node:fs/promises";
import {prepare,hash,upload} from "./media";
import {stageDelivery} from "./delivery";
type Manifest={item:string;tag:string;requests:string[];stage:string;pending:string[]|null;media:number;objects:number};
type Probe=(id:string,expected:string|null)=>Promise<void>;
const digests=["69313e3988b84dd33e653385a8a4c34fe9ca44b837004b6b79cc33a2e30bddef","534f784aa16271cd81f04dafa9dfcfec5d77f90099a49a5db541f2bca96fdd72"];
const ensure=(ok:unknown)=>{if(!ok)throw Error()};
export async function runFinal(client:SupabaseClient,owner:string,probe:Probe,record:(msg:string)=>Promise<void>){
 const rpc=async(name:string,args:Record<string,unknown>={})=>{
  const r=await client.rpc(name,args);
  if(r.error||!r.data)throw Error();
  return r.data;
 };
 const step=async(step:string):Promise<Manifest>=>rpc("p5_once_check",{step});
 let m=await step("status");
 if(m.stage==="done")return "Already cleaned. Check the saved result before closing.";
 let phase="setup",passed=false,started=false;
 const read=async():Promise<Row>=>{
  const rows:Row[]=await rpc("studio_records");
  const row=rows.find(x=>x.id===m.item);
  if(!row||row.kind!=="project"||row.data.title!=="Phase 5 sample "+m.tag||row.data.summary!=="Synthetic file check")throw Error();
  return row;
 };
 const change=async(row:Row,op:string,payload:Record<string,string>={})=>{
  ensure(await rpc("studio_change",{op,section:"project",item:m.item,expected:row.updated_at,payload})===m.item);
 };
 const hide=async()=>{
  const current=await read();
  if(current.is_visible)await change(current,"hide");
  ensure(!(await read()).is_visible);
 };
 const put=async(row:Row,i:number)=>{
  const slot=i===0||i===3?"cover":"gallery";
  const file=await prepare(await readFile("public/upload-samples/"+(i<2?"A":"B")+".png"),"image/png",slot);
  ensure(hash(file.bytes)===digests[i<2?0:1]);
  await upload(client,owner,{item_id:m.item,expected:row.updated_at,purpose:slot,caption_text:"Synthetic "+(i+1),request_key:m.requests[i]},file);
  const next=await read();
  ensure(next.revision===row.revision+1);
  return next;
 };
 const order=(row:Row)=>row.assets?.map(x=>x.id)??[];
 const verify=(row:Row,ids:string[])=>{
  ensure(order(row).join()===ids.join()&&row.assets?.[0].cover&&row.assets.every((a,i)=>a.cover===(i===0))&&!row.skill_ids?.length);
  ensure(!row.data.featured&&!row.data.demo&&!row.data.repo&&!row.data.outcome&&!row.data.problem&&!row.data.contribution);
 };
 const publish=async(row:Row)=>{
  await stageDelivery(client,owner,m.item,row.updated_at);
  await change(row,"publish");
  return read();
 };
 const edit=async(row:Row,action_name:string,ordering:string[]|null)=>{
  ensure(await rpc("studio_media_edit",{item_id:m.item,expected:row.updated_at,action_name,ordering})===m.item);
  return read();
 };
 if(m.stage==="ready"){
  m=await step("start");
  started=true;
 }
 try{
  if(started){
   phase="private uploads";
   let row=await read();
   ensure(!row.published_id&&!row.is_visible&&!row.archived_at&&row.revision===1);
   for(let i=0;i<3;i++)row=await put(row,i);
   const [a,x,y]=order(row);
   ensure(new Set([a,x,y]).size===3&&a&&x&&y);
   phase="gallery reload";
   row=await edit(row,"order",[y,x]);verify(row,[a,y,x]);
   await record("Gallery order passed on a fresh database read.");
   phase="release A";
   await probe(a,null);
   row=await publish(row);
   ensure(!row.is_visible&&!row.draft_id&&row.published_id);
   await probe(a,null);
   await change(row,"show");
   await probe(a,digests[0]);
   phase="draft B";
   row=await read();
   await change(row,"save",{title:String(row.data.title),summary:"Synthetic file check"});
   row=await put(await read(),3);
   const b=order(row)[0];
   ensure(b&&b!==a);verify(row,[b,y,x]);
   await probe(b,null);await probe(a,digests[0]);
   phase="replacement B";
   row=await publish(row);
   const live=row.published_id;
   ensure(live&&!row.draft_id);
   await probe(a,null);await probe(b,digests[1]);
   phase="private rollback";
   row=await edit(row,"rollback",null);
   ensure(row.draft_id&&row.published_id===live&&row.is_visible);
   verify(row,[a,y,x]);
   await probe(a,null);await probe(b,digests[1]);
   phase="withdrawal";
   await hide();
   for(const id of [a,b,x,y])await probe(id,null);
   passed=true;
   await record("Gallery, delivery, replacement, private rollback and withdrawal passed.");
  }
 }catch{await record("Stopped at "+phase+". No automatic republication.")}
 finally{
  if(m.stage==="running"){
   await hide();
   m=await step("remove");
  }
  if(m.stage==="removing"){
   for(const path of m.pending??[]){
    ensure(path.startsWith("private/"+owner+"/")||path.startsWith("delivery/"));
    const result=await client.storage.from("portfolio-private").remove([path]);
    if(result.error)break;
   }
   m=await step("finish");
  }
 }
 ensure(m.stage==="done");
 return (passed&&m.media===4&&m.objects===8?"PASS":started?"CHECK STOPPED at "+phase:"Cleanup resumed")+" · Clean · "+m.media+" media · "+m.objects+" objects";
}
