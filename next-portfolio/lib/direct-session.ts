import {randomBytes} from "node:crypto";
import {createServerClient} from "@supabase/ssr";
import {NextRequest,NextResponse} from "next/server";
import {access} from "./access";

type Config={url:string;key:string;id:string;origin:string};
const tag="__Host-studio-once";
const base={path:"/",secure:true,httpOnly:true};
const headers={"Cache-Control":"private, no-store","Referrer-Policy":"no-referrer","X-Content-Type-Options":"nosniff"};
const fail=(status=403)=>NextResponse.json({ok:false},{status,headers});
const random=()=>randomBytes(32).toString("hex");
async function body(request:NextRequest){
 const n=Number(request.headers.get("content-length"));
 if(!Number.isInteger(n)||n<2||n>6144||request.headers.has("content-encoding"))throw Error();
 const reader=request.body?.getReader();
 if(!reader)throw Error();
 const parts:Uint8Array[]=[];let size=0;
 for(;;){
  const {value,done}=await reader.read();
  if(done)break;
  size+=value.byteLength;
  if(size>n){await reader.cancel();throw Error()}
  parts.push(value);
 }
 if(n!==size)throw Error();
 return JSON.parse(Buffer.concat(parts).toString("utf8"));
}
// Single-process Cloud review only. Restart or worker change invalidates pending requests.
export function directHandler(transport:typeof fetch=fetch){
 const pending=new Map<string,{value:string;expires:number}>();
 let since=0,issued=0;
 return async(request:NextRequest,env:Config|null)=>{
  try{
   const h=request.headers;
   if(!env||request.method!=="POST"||h.get("origin")!==env.origin||
    h.get("sec-fetch-site")!=="same-origin"||h.get("content-type")!=="application/json"||
    request.nextUrl.search)return fail();
   const prefix="sb-"+new URL(env.url).hostname.split(".")[0]+"-auth-token";
   if(request.cookies.getAll().some(c=>c.name.startsWith(prefix)))return fail(409);
   const input=await body(request);
   const now=Date.now();
   for(const [k,v] of pending)if(v.expires<=now)pending.delete(k);
   if(input.op==="begin"&&Object.keys(input).length===1){
    if(now-since>=60000){since=now;issued=0}
    if(++issued>12||pending.size>=48)return fail(429);
    const key=random(),value=random();
    pending.set(key,{value,expires:now+180000});
    const res=NextResponse.json({nonce:value},{headers});
    res.cookies.set(tag,key,{...base,sameSite:"strict",maxAge:180});
    return res;
   }
   const key=request.cookies.get(tag)?.value??"";
   const ticket=pending.get(key);
   if(!ticket||ticket.value!==input.nonce||input.op!=="finish"||Object.keys(input).length!==3||
    typeof input.refresh!=="string"||!input.refresh.length||input.refresh.length>4096)return fail();
   pending.delete(key);
   const staged=new Map<string,{value:string;maxAge:number}>();
   let refreshed=false;
   const client=createServerClient(env.url,env.key,{
    cookies:{getAll:()=>[],setAll(items){
     for(const {name,value,options} of items){
      if(name!==prefix&&!name.startsWith(prefix+"."))throw Error();
      if(value)staged.set(name,{value,maxAge:Math.min(28800,options.maxAge??28800)});
      else staged.delete(name);
     }
    }},
    global:{fetch:(url,init)=>{
     const target=new URL(String(url));
     if(target.origin!==env.url)throw Error();
     if(target.pathname.endsWith("/token")){
      if(refreshed)throw Error();
      refreshed=true;
     }
     return transport(url,{...init,cache:"no-store",redirect:"error",signal:AbortSignal.timeout(10000)});
    }}
   });
   const result=await client.auth.refreshSession({refresh_token:input.refresh});
   if(result.error||result.data.user?.id!==env.id||await access(client,env.id)!=="owner"||!staged.size)return fail();
   const response=NextResponse.json({ok:true},{headers});
   response.cookies.set(tag,"",{...base,sameSite:"strict",maxAge:0});
   for(const [name,c] of staged)response.cookies.set(name,c.value,{...base,sameSite:"lax",maxAge:c.maxAge});
   return response;
  }catch{return fail()}
 };
}
