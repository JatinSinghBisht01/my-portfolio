"use server";
import {stageDelivery} from "../../lib/delivery";
import {headers} from "next/headers";
import {access,sameOrigin} from "../../lib/access";
import {session} from "../../lib/server";
import {sections,parse,type Data,type Row,type Section} from "../../lib/studio-fields";

export async function content(op:string,section:Section,id:string|null,expected:string|null,raw:Data):Promise<{rows?:Row[];savedId?:string;error?:string}>{
 const ctx=await session(true);
 if(!ctx || !sameOrigin((await headers()).get("origin"),ctx.env.origin) ||
    await access(ctx.client,ctx.env.id)!=="owner")return {error:"Owner verification required."};
 if(ctx.env.url!=="https://txfxuzmevqomjwracmof.supabase.co")return {error:"Unexpected project. Writes disabled."};
 if(!Object.hasOwn(sections,section)||!["list","check","gallery","rollback","save","publish","order","hide","show","archive","restore"].includes(op))return {error:"Invalid request."};
 const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
 if(id!==null && (typeof id!=="string"||typeof expected!=="string"))return {error:"Invalid selection."};
 if(id!==null && (!uuid.test(id)||!expected||!Number.isFinite(Date.parse(expected))))return {error:"Reload before editing."};
 if(!raw||typeof raw!=="object"||Array.isArray(raw))return {error:"Invalid fields."};
 let payload:Data={};
 if(op==="save"){
  try{payload=parse(section,raw);if(!id && Array.isArray(payload.skills) && !payload.skills.length)delete payload.skills;}catch(e){return {error:e instanceof Error?e.message:"Invalid fields."}}
 }
 if(op==="order"){
  if(!/^\d{1,6}$/.test(String(raw.position)))return {error:"Use a rank between 0 and 999999."};
  payload={position:String(raw.position)};
 }
 let savedId:string|undefined;
 const unavailable="Supabase content unavailable. Check migrations 006 through 009, then refresh.";
 try{
  if(op==="check"){
   const result=await ctx.client.rpc("studio_check");
   if(result.error || result.data!==true)return {error:"Database check did not pass. No test records were committed."};
  }else if(op!=="list"){
   if(op==="publish"&&id&&expected){
    try{await stageDelivery(ctx.client,ctx.env.id,id,expected)}
    catch{return {error:"File verification failed. Check migration 009 and refresh. Published content is unchanged."}}
   }
   const gallery=raw.order;
   if(op==="gallery"&&(!Array.isArray(gallery)||!gallery.length||gallery.some(v=>typeof v!=="string"||!uuid.test(v))))return {error:"Invalid gallery order."};
   const result=op==="gallery"||op==="rollback"?
    await ctx.client.rpc("studio_media_edit",{item_id:id,expected,action_name:op==="gallery"?"order":"rollback",ordering:op==="gallery"?gallery:null}):
    await ctx.client.rpc("studio_change",{op,section,item:id,expected,payload});
   if(result.error){
    if(result.error.code==="PGRST202")return {error:unavailable};
    if(result.error.message==="invalid skill reference")return {error:"Remove archived skills or restore them, then refresh."};
    if(result.error.message==="unknown field" && payload.skills)return {error:"Check migration 007 before saving linked skills."};
    if(result.error.message==="stale")return {error:"Another edit was saved. Refresh before continuing."};
    if(result.error.code==="42501")return {error:"Owner verification required."};
    return {error:"Change rejected. Check the fields and refresh the record."};
   }
   if(typeof result.data!=="string"||!uuid.test(result.data))return {error:"Refresh the list before retrying."};
   savedId=result.data;
  }
  const {data,error}=await ctx.client.rpc("studio_records");
  if(error||!Array.isArray(data))return {error:savedId?"Saved to Supabase. Refresh to load this revision.":unavailable};
  return {rows:data as Row[],savedId};
 }catch{return {error:"Connection interrupted. Refresh before retrying."}}
}
