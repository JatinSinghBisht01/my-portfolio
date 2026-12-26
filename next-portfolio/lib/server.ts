import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { settings } from "./config";

export const secure = {path:"/",secure:true,httpOnly:true,sameSite:"lax" as const};
export async function session(write=false) {
 const env=settings(process.env);
 if(!env) return null;
 const jar=await cookies();
 const client=createServerClient(env.url,env.key,{
  cookieOptions:secure,
  cookies:{
   getAll:()=>jar.getAll(),
   setAll(items){if(write) for(const {name,value,options} of items)
    jar.set(name,value,{...options,...secure});}
  },
  global:{fetch:(input,init)=>fetch(input,{...init,cache:"no-store",redirect:"error",signal:init?.signal ? AbortSignal.any([init.signal,AbortSignal.timeout(10000)]) : AbortSignal.timeout(10000)})}
 });
 return {env,client};
}
