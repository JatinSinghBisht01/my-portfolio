import {NextResponse,type NextRequest} from "next/server";
import {createServerClient} from "@supabase/ssr";
import {settings} from "./lib/config";

export async function proxy(request:NextRequest){
 const env=settings(process.env);
 if(request.nextUrl.pathname.startsWith("/admin/direct/")){
  const nonce=crypto.randomUUID().replaceAll("-","");
  const policy="default-src 'none'; script-src 'nonce-"+nonce+"' 'strict-dynamic'; style-src 'self' 'nonce-"+nonce+"'; connect-src 'self' https://txfxuzmevqomjwracmof.supabase.co; form-action 'none'; base-uri 'none'; frame-ancestors 'none'; object-src 'none'";
  const safe=new Headers(request.headers);
  safe.set("Content-Security-Policy",policy);
  const res=NextResponse.next({request:{headers:safe}});
  res.headers.set("Content-Security-Policy",policy);
  res.headers.set("Cache-Control","private, no-store");
  res.headers.set("Referrer-Policy","no-referrer");
  res.headers.set("X-Frame-Options","DENY");
  res.headers.set("X-Robots-Tag","noindex, nofollow");
  return res;
 }
 let response=NextResponse.next({request});
 if(env){
  const client=createServerClient(env.url,env.key,{
   global:{fetch:(url,init)=>fetch(url,{...init,cache:"no-store",redirect:"error",signal:AbortSignal.timeout(10000)})},
   cookieOptions:{path:"/",httpOnly:true,secure:true,sameSite:"lax"},
   cookies:{
    getAll:()=>request.cookies.getAll(),
    setAll(items){
     for(const c of items) request.cookies.set(c.name,c.value);
     response=NextResponse.next({request});
     for(const c of items) response.cookies.set(c.name,c.value,{...c.options,httpOnly:true,secure:true,sameSite:"lax",path:"/"});
    }
   }
  });
  try { await client.auth.getClaims() } catch { /* Page and actions check independently. */ }
 }
 response.headers.set("Cache-Control","private, no-store, max-age=0");
 response.headers.set("Referrer-Policy","no-referrer");
 response.headers.set("X-Frame-Options","DENY");
 response.headers.set("X-Robots-Tag","noindex, nofollow");
 return response;
}
export const config={matcher:["/admin/:path*"]};
