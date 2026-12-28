import type {SupabaseClient} from "@supabase/supabase-js";
import {createHash} from "node:crypto";
import type {Row} from "./studio-fields";
const digest=(b:Buffer)=>createHash("sha256").update(b).digest("hex");
const valid=(value:string)=>/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value);
const matches=(data:Buffer,mime:string,expected:string)=>{
 if(digest(data)!==expected)return false;
 return mime==="application/pdf"?data.length<=10000000&&data.toString("ascii",0,5)==="%PDF-":
 mime==="image/webp"&&data.length<=5000000&&data.toString("ascii",0,4)==="RIFF"&&data.toString("ascii",8,12)==="WEBP";
};
export async function stageDelivery(client:SupabaseClient,owner:string,id:string,expected:string){
 const list=await client.rpc("studio_records");
 const row:Row|undefined=list.data?.find((x:Row)=>x.id===id);
 if(list.error||!row?.draft_id||row.updated_at!==expected||row.archived_at)throw Error();
 for(const asset of row.assets??[]){
  if(!valid(asset.id))throw Error();
  const current=await client.rpc("studio_file",{asset:asset.id});
  const source=current.data;
  if(current.error||!source?.key?.startsWith("private/"+owner+"/"))throw Error();
  const bucket=client.storage.from("portfolio-private");
  const path="delivery/"+asset.id;
  const original=await bucket.download(source.key);
  if(original.error||!original.data)throw Error();
  const bytes=Buffer.from(await original.data.arrayBuffer());
  if(!matches(bytes,source.mime,source.hash))throw Error();
  const prior=await bucket.download(path);
  if(!prior.data){
   const put=await bucket.upload(path,bytes,{contentType:source.mime,cacheControl:"0",upsert:false});
   if(put.error)throw Error();
  }
  const read=prior.data?prior:await bucket.download(path);
  if(!read.data||digest(Buffer.from(await read.data.arrayBuffer()))!==source.hash)throw Error();
 }
}
export async function publicFile(client:SupabaseClient,id:string){
 const headers={"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff","Content-Security-Policy":"default-src 'none'; sandbox","Referrer-Policy":"no-referrer"};
 const unavailable=()=>new Response(null,{status:404,headers});
 if(!valid(id))return unavailable();
 try{
  const lookup=()=>client.rpc("portfolio_asset",{asset:id});
  const {data,error}=await lookup();
  if(error||!data||!["image/webp","application/pdf"].includes(data.mime))return unavailable();
  const read=await client.storage.from("portfolio-private").download("delivery/"+id);
  if(read.error||!read.data||read.data.size!==data.bytes)return unavailable();
  const bytes=Buffer.from(await read.data.arrayBuffer());
  if(!matches(bytes,data.mime,data.digest))return unavailable();
  const check=await lookup();
  if(check.error||check.data?.digest!==data.digest)return unavailable();
  return new Response(read.data,{headers:{...headers,"Content-Type":data.mime,"Content-Disposition":data.mime==="application/pdf"?'attachment; filename="document.pdf"':"inline"}});
 }catch{return unavailable()}
}
