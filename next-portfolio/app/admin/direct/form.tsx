"use client";
import {createBrowserClient} from "@supabase/ssr";
import {useEffect,useRef,useState,type FormEvent} from "react";
async function post(body:object){
 const r=await fetch("/admin/direct/session/",{method:"POST",headers:{"Content-Type":"application/json"},
  body:JSON.stringify(body),credentials:"same-origin",cache:"no-store",redirect:"error",signal:AbortSignal.timeout(30000)});
 if(!r.ok)throw Error(r.status===409?"existing":"handoff");
 return r.json();
}
function memoryClient(url:string,key:string){
 return createBrowserClient(url,key,{
  auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},isSingleton:false,
  cookies:{getAll(){throw Error()},setAll(){throw Error()}},
  global:{fetch:(u,i)=>{
   const dest=new URL(String(u));
   const route=dest.pathname;
   const allowed=(route==="/auth/v1/token"&&dest.search==="?grant_type=password")||
     (!dest.search&&(route==="/auth/v1/user"||route==="/rest/v1/rpc/portfolio_owner_identity"||
     /^\/auth\/v1\/factors\/[a-f0-9-]{36}\/(challenge|verify)$/.test(route)));
   if(dest.origin!==url||!allowed)throw Error();
   return fetch(u,{...i,credentials:"omit",cache:"no-store",redirect:"error",referrerPolicy:"no-referrer",signal:AbortSignal.timeout(12000)});
  }}
 });
}
export default function Form({url,publishable}:{url:string;publishable:string}){
 const [step,setStep]=useState<"password"|"code"|"stopped">("password");
 const [busy,setBusy]=useState(false);
 const [label,setLabel]=useState("Sign-in stopped");
 const expired=useRef(false);
 const locked=useRef(false);
 const current=useRef<{client:ReturnType<typeof memoryClient>;nonce:string;factor:string}|null>(null);
 useEffect(()=>{
  expired.current=false;
  const clear=()=>{expired.current=true;current.current=null;setStep("stopped")};
  window.addEventListener("pagehide",clear);
  const timer=window.setTimeout(clear,180000);
  return ()=>{window.removeEventListener("pagehide",clear);clearTimeout(timer);current.current=null};
 },[]);
 async function submit(event:FormEvent<HTMLFormElement>){
  event.preventDefault();
  if(expired.current||locked.current||step==="stopped")return;
  locked.current=true;setBusy(true);
  const data=new FormData(event.currentTarget);event.currentTarget.reset();
  try{
   if(step==="password"){
    const {nonce}=await post({op:"begin"});
    if(typeof nonce!=="string")throw Error();
    const client=memoryClient(url,publishable);
    const login=await client.auth.signInWithPassword({email:String(data.get("email")),password:String(data.get("password"))});
    if(login.error||!login.data.session||login.data.user.is_anonymous)throw Error();
    const identity=await client.rpc("portfolio_owner_identity");
    if(identity.error||identity.data!==true)throw Error();
    const list=await client.auth.mfa.listFactors();
    const factors=list.data?.totp.filter(f=>f.status==="verified");
    if(expired.current||list.error||factors?.length!==1)throw Error();
    current.current={client,nonce,factor:factors[0].id};
    setStep("code");return;
   }
   const active=current.current;current.current=null;
   if(!active)throw Error();
   const result=await active.client.auth.mfa.challengeAndVerify({factorId:active.factor,code:String(data.get("code"))});
   if(expired.current||result.error||!result.data.refresh_token)throw Error();
   const saved=await post({op:"finish",nonce:active.nonce,refresh:result.data.refresh_token});
   if(saved.ok!==true)throw Error();
   window.location.replace("/admin/");
  }catch(e){
   current.current=null;
   setLabel(e instanceof Error&&e.message==="existing"?"Sign out of the existing Studio session first":step==="password"?"Sign-in stopped before MFA":"Verification or session handoff stopped");
   setStep("stopped");
  }
  finally{locked.current=false;setBusy(false)}
 }
 if(step==="stopped")return <p role="alert">{label}. Keep your authenticator and report this status.</p>;
 return <form className="owner my-6 grid gap-4" method="post" onSubmit={submit}>
 {step==="password"?<><label>Email<input name="email" type="email" autoComplete="username" required/></label>
 <label>Password<input type="password" name="password" autoComplete="current-password" required/></label></>:
 <label>Authenticator code<input name="code" autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6}" required/></label>}
 <button disabled={busy}>{busy?"Checking…":step==="password"?"Continue":"Verify authenticator"}</button></form>
}
