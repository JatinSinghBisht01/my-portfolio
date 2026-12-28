"use server";
import {headers} from "next/headers";
import {access,sameOrigin} from "../../lib/access";
import {session} from "../../lib/server";
export type Safety={private:boolean;bytes:number;missing:number;orphans:{id:string;bytes:number;expired:string}[]};
export async function safety(remove?:string):Promise<Safety|null>{
 try{
  const ctx=await session(true);
  if(!ctx||ctx.env.url!=="https://txfxuzmevqomjwracmof.supabase.co"||!sameOrigin((await headers()).get("origin"),ctx.env.origin)||await access(ctx.client,ctx.env.id)!=="owner")return null;
  if(remove!==undefined){
   if(typeof remove!=="string"||!/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(remove))return null;
   const target=await ctx.client.rpc("studio_orphan",{asset:remove});
   if(target.error||!target.data?.startsWith("private/"+ctx.env.id+"/"))return null;
   const result=await ctx.client.storage.from("portfolio-private").remove([target.data]);
   if(result.error||result.data?.length!==1)return null;
  }
  const result=await ctx.client.rpc("studio_safety");
  return result.error?null:result.data;
 }catch{return null}
}
