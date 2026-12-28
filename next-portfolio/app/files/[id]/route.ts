import {createClient} from "@supabase/supabase-js";
import {publicFile} from "../../../lib/delivery";
import {settings} from "../../../lib/config";
export const dynamic="force-dynamic";
export async function GET(_request:Request,{params}:{params:Promise<{id:string}>}){
 const env=settings(process.env);
 if(!env||env.url!=="https://txfxuzmevqomjwracmof.supabase.co")return new Response(null,{status:404});
 // No visitor or owner cookies. RLS evaluates every request as anonymous.
 const client=createClient(env.url,env.key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},
  global:{fetch:(url,init)=>fetch(url,{...init,redirect:"error",signal:AbortSignal.timeout(12000),cache:"no-store"})}});
 return publicFile(client,(await params).id);
}
