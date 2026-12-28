"use server";
import {verificationTransport} from "../../lib/mfa-transport";
import {checkTotp,mfaFailure} from "../../lib/mfa";
import {authFailure} from "../../lib/auth-errors";
import {headers,cookies} from "next/headers";
import {redirect} from "next/navigation";
import {access,sameOrigin} from "../../lib/access";
import {session} from "../../lib/server";

type Result={message:string;stop?:boolean; qr?:string; factor?:string};
const failed={message:"Session unavailable. Reload Studio and sign in again. [AUTH-SESSION]"};
export async function ownerAction(_previous:Result, form:FormData):Promise<Result>{
 const transport=form.get("intent")==="verify"?verificationTransport():undefined;
 try{return await submit(form,transport)}
 finally{await transport?.close()}
}
async function submit(form:FormData,transport?:ReturnType<typeof verificationTransport>):Promise<Result>{
 const ctx=await session(true,transport);
 if(!ctx) return {message:"Studio configuration unavailable. [AUTH-CONFIG]"};
 if(!sameOrigin((await headers()).get("origin"),ctx.env.origin))
  return {message:"Open the private Studio URL directly and reload. [AUTH-ORIGIN]"};
 const {client,env}=ctx;
 const auth=client.auth;
 const field=(key:string)=>String(form.get(key)??"");
 const intent=field("intent"), email=field("email").trim(), password=field("password");
 if(!["login","logout","enroll","verify"].includes(intent))return failed;
 const code=field("code").trim();
 try {
  if(intent==="logout"){
   const {error}=await auth.signOut({scope:"local"});
   const jar=await cookies();
   for(const {name} of jar.getAll()) if(name.startsWith("sb-"+new URL(env.url).hostname.split(".")[0]+"-auth-token")) jar.delete(name);
   if(error) return {message:"Browser session cleared. Server revocation could not be confirmed. Reload before continuing."};
  }else if(intent==="login"){
   if(!email || email.length>254 || !password || password.length>1024) return failed;
   const result=await auth.signInWithPassword({email,password});
   if(result.error || !result.data.user) return authFailure(result.error);
   if(result.data.user.id!==env.id || result.data.user.is_anonymous){
    await auth.signOut({scope:"local"});
    return failed;
   }
  }else{
   let factorId="";
   const gate=await access(client,env.id,id=>{factorId=id});
   if(intent==="enroll" && gate==="enroll"){
    const factors=await auth.mfa.listFactors();
    if(factors.error) return failed;
    for(const f of factors.data.all) if(f.status==="unverified" && f.factor_type==="totp")
     await auth.mfa.unenroll({factorId:f.id});
    const result=await auth.mfa.enroll({factorType:"totp",issuer:"JSB Portfolio"});
    if(result.error) return {message:"Authenticator setup failed. Check TOTP settings. [AUTH-ENROLL]"};
    // Only returned transiently to this owner's private browser session.
    return {message:"Scan privately with your authenticator, then verify.",qr:result.data.totp.qr_code,factor:result.data.id};
   }else if(intent==="verify" && (gate==="challenge" || gate==="enroll")){
    if(!/^\d{6}$/.test(code))return {message:"Enter six digits. [MFA-FORM]"};
    if(gate==="enroll"){
     const factors=await auth.mfa.listFactors();
     if(factors.error)return mfaFailure("list",factors.error);
     factorId=factors.data.all.find(f=>f.factor_type==="totp" && f.status==="unverified" && f.id===field("factor"))?.id??"";
    }
    if(!factorId)return mfaFailure("list",{code:"mfa_factor_not_found"});
    const failure=await checkTotp(auth.mfa,factorId,code);
    if(failure)return gate==="enroll"?{...failure,factor:factorId}:failure;
   }else return failed;
  }
 }catch{return {message:"Could not complete the server request. [AUTH-SERVER]"}}
 redirect("/admin/");
}
