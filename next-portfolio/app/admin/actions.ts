"use server";
import {authFailure} from "../../lib/auth-errors";
import {headers,cookies} from "next/headers";
import {redirect} from "next/navigation";
import {access,sameOrigin} from "../../lib/access";
import {session} from "../../lib/server";

type Result={message:string; qr?:string; factor?:string};
const failed={message:"Session unavailable. Reload Studio and sign in again. [AUTH-SESSION]"};
export async function ownerAction(_previous:Result, form:FormData):Promise<Result>{
 const ctx=await session(true);
 if(!ctx) return {message:"Studio configuration unavailable. [AUTH-CONFIG]"};
 if(!sameOrigin((await headers()).get("origin"),ctx.env.origin))
  return {message:"Open the private Studio URL directly and reload. [AUTH-ORIGIN]"};
 const {client,env}=ctx;
 const auth=client.auth;
 const field=(key:string)=>String(form.get(key)??"");
 const intent=field("intent"), email=field("email").trim(), password=field("password");
 const code=field("code").trim();
 try {
  if(intent==="logout"){
   const {error}=await auth.signOut({scope:"local"});
   const jar=await cookies();
   for(const {name} of jar.getAll()) if(name.startsWith("sb-"+new URL(env.url).hostname.split(".")[0]+"-auth-token")) jar.delete(name);
   if(error) return {message:"Browser session cleared. Server revocation could not be confirmed. Reload before continuing."};
  }else if(intent==="request"){
   if(email && email.length<=254) await auth.resetPasswordForEmail(email,{redirectTo:env.origin+"/admin/"});
   return {message:"If eligible, check your email for a recovery code."};
  }else if(intent==="login" || intent==="recover"){
   if(!email || email.length>254 || password.length>1024) return {message:"Check the form and try again. [AUTH-FORM]"};
   const result=intent==="login"
    ? await auth.signInWithPassword({email,password})
    : await auth.verifyOtp({email,token:code,type:"recovery"});
   if(result.error || !result.data.user) return authFailure(result.error,intent==="recover");
   if(result.data.user.id!==env.id || result.data.user.is_anonymous){
    await auth.signOut({scope:"local"});
    return failed;
   }
  }else{
   const gate=await access(client,env.id);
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
    const factors=await auth.mfa.listFactors();
    const factor=factors.data?.all.find(f=>f.factor_type==="totp" &&
     (gate==="challenge"? f.status==="verified":f.status==="unverified" && f.id===field("factor")));
    if(!factor || !/^\d{6}$/.test(code)) return failed;
    const attempt=await auth.mfa.challengeAndVerify({factorId:factor.id,code});
    if(attempt.error) return {message:"Verification failed. Retry the challenge or restart enrollment. [AUTH-MFA]"};
   }else if(intent==="password" && gate==="owner"){
    if(password.length<14 || password.length>1024 || password!==field("confirm")) return failed;
    const change=await auth.updateUser({password});
    if(change.error) return failed;
    if((await auth.signOut({scope:"global"})).error) return {message:"Password changed. Verify session revocation before continuing."};
   }else return failed;
  }
 }catch{return {message:"Could not complete the server request. [AUTH-SERVER]"}}
 redirect("/admin/");
}
