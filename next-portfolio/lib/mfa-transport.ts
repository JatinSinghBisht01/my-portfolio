import {EnvHttpProxyAgent, fetch as send} from "undici";

// One dispatcher per verification action. The upstream proxy still controls egress.
export function verificationTransport(){
 const dispatcher=new EnvHttpProxyAgent({connections:1,pipelining:1,allowH2:false});
 return {
  async post(url:string,init:RequestInit){
   if(init.method!=="POST" || typeof init.body!=="string") throw new TypeError("Unexpected MFA request");
   const response=await send(url,{dispatcher,method:"POST",body:init.body,
    headers:Array.from(new Headers(init.headers).entries()),redirect:"error",
    cache:"no-store",signal:init.signal});
   // Consume the challenge before submitting verification on the same pool.
   return new Response(await response.arrayBuffer(),{
    status:response.status,headers:Array.from(response.headers.entries())
   });
  },
  close:()=>dispatcher.destroy()
 };
}
