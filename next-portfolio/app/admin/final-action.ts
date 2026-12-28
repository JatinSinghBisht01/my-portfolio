"use server";
import {headers} from "next/headers";
import {appendFile,readFile} from "node:fs/promises";
import {createClient} from "@supabase/supabase-js";
import {session} from "../../lib/server";
import {access,sameOrigin} from "../../lib/access";
import {runFinal} from "../../lib/final-check";
import {hash} from "../../lib/media";
const file="/workspace/portfolio-review-data/phase5-result.log";
let busy=false;
export async function finalAction(){
 const ctx=await session(true);
 if(!ctx||!sameOrigin((await headers()).get("origin"),ctx.env.origin)||await access(ctx.client,ctx.env.id)!=="owner"||
 ctx.env.url!=="https://txfxuzmevqomjwracmof.supabase.co"||process.env.VERCEL||process.env.PORT!=="3001")return "Private Cloud owner session required.";
 if(busy)return "Already running. Keep this tab open.";
 busy=true;
 const record=async(msg:string)=>appendFile(file,new Date().toISOString()+" "+msg+"\n",{mode:0o600});
 try{
  const anon=createClient(ctx.env.url,ctx.env.key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},
   global:{fetch:(u,i)=>fetch(u,{...i,cache:"no-store",redirect:"error",signal:AbortSignal.timeout(10000)})}});
  const result=await runFinal(ctx.client,ctx.env.id,async(id,expected)=>{
   if(!/^[a-f0-9-]{36}$/.test(id))throw Error();
   const check=await anon.rpc("portfolio_asset",{asset:id});
   if(check.error||(expected?check.data?.digest!==expected:check.data!==null))throw Error();
   const r=await fetch("http://127.0.0.1:3001/files/"+id+"/",{credentials:"omit",cache:"no-store",redirect:"error",signal:AbortSignal.timeout(25000)});
   if(!r.headers.get("cache-control")?.includes("no-store")||(expected?
     r.status!==200||hash(Buffer.from(await r.arrayBuffer()))!==expected:r.status!==404))throw Error();
  },record);
  await record(result);
  return (await readFile(file,"utf8")).trim().split("\n").slice(-4).join("\n");
 }catch{return "Run or cleanup incomplete. Check setup and owner access. If visible, hide only the Phase 5 sample now. Use the same button to resume cleanup."}
 finally{busy=false}
}
