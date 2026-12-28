import {access,sameOrigin} from "../../../lib/access";
import {session} from "../../../lib/server";
import {hash,MediaError,prepare,upload} from "../../../lib/media";
export const runtime="nodejs";
const uuid=/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const fail=(error:string,status=400)=>Response.json({error},{status});
export async function POST(req:Request){
 try{
  const ctx=await session(true);
  if(!ctx||ctx.env.url!=="https://txfxuzmevqomjwracmof.supabase.co"||!sameOrigin(req.headers.get("origin"),ctx.env.origin)||await access(ctx.client,ctx.env.id)!=="owner")return fail("Owner verification required.",403);
  const h=(k:string)=>req.headers.get(k)??"";
  const asset=h("x-asset");
  if(asset){
   if(!uuid.test(asset))return fail("Invalid file.");
   const {data,error}=await ctx.client.rpc("studio_file",{asset});
   if(error||!data?.key?.startsWith("private/"+ctx.env.id+"/"))return fail("File unavailable.",404);
   const file=await ctx.client.storage.from("portfolio-private").download(data.key);
   if(!file.data||hash(Buffer.from(await file.data.arrayBuffer()))!==data.hash)return fail("File unavailable.",409);
   return new Response(file.data,{headers:{"Content-Type":data.mime,"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff","Content-Disposition":"attachment"}});
  }
  const purpose=h("x-slot"),item_id=h("x-item"),expected=h("x-version"),request_key=h("x-request-id");
  const caption_text=decodeURIComponent(h("x-caption")).trim();
  if(!uuid.test(item_id)||!uuid.test(request_key)||!Number.isFinite(Date.parse(expected))||caption_text.length>240||(["cover","gallery"].includes(purpose)&&!caption_text))return fail("Select a saved draft and include project image alt text.");
  const limit=(purpose==="resume"||purpose==="certificate_pdf")?10000000:5000000;
  if(!req.body||Number(h("content-length"))>limit)return fail("File exceeds the upload limit.",413);
  const reader=req.body.getReader(),chunks:Buffer[]=[];
  let size=0;
  while(true){
   const {done,value}=await reader.read();if(done)break;
   size+=value.length;
   if(size>limit){await reader.cancel();return fail("File exceeds the upload limit.",413)}
   chunks.push(Buffer.from(value));
  }
  const file=await prepare(Buffer.concat(chunks),h("content-type"),purpose);
  await upload(ctx.client,ctx.env.id,{item_id,expected,purpose,caption_text,request_key},file);
  return Response.json({saved:true});
 }catch(e){return e instanceof MediaError?fail(e.message):fail("Upload interrupted. Refresh to check the private draft.",503)}
}
