import "server-only";
import type {verificationTransport} from "./mfa-transport";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { settings } from "./config";

export const secure = {path:"/",secure:true,httpOnly:true,sameSite:"lax" as const};
export async function session(write=false, transport?:ReturnType<typeof verificationTransport>) {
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
  global:{fetch:(input,init)=>{
   const signal=init?.signal ? AbortSignal.any([init.signal,AbortSignal.timeout(10000)]) : AbortSignal.timeout(10000);
   if(transport && typeof input==="string" && input.startsWith(env.url+"/auth/v1/factors/") &&
      /\/(challenge|verify)$/.test(input))return transport.post(input,{...init,signal});
   return fetch(input,{...init,cache:"no-store",redirect:"error",signal});
  }}
 });
 return {env,client};
}
