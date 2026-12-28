import type {SupabaseClient} from "@supabase/supabase-js";
type Stage="list"|"challenge"|"verify";
export function mfaFailure(stage:Stage,error:unknown){
 const e=error as {status?:number;code?:string;name?:string}|null;
 const status=typeof e?.status==="number" && Number.isInteger(e.status) && e.status>=100 && e.status<=599?e.status:0;
 const code=e?.code;
 function result(category:string,help:string){
  return {message:help+" [MFA-"+stage.toUpperCase()+"-"+category+(status?"-"+status:"")+"]"};
 }
 if(status===429 || code==="over_request_rate_limit")return result("LIMIT","Rate limited. Stop attempts and wait for the limit to clear.");
 if(code==="mfa_ip_address_mismatch")return {...result("IP","Challenge rejected by the network address or reuse check. Stop here and report this label."),stop:true};
 if(code==="mfa_challenge_expired")return result("EXPIRED","Challenge expired. Reload Studio to refresh the session.");
 if(code==="mfa_factor_not_found")return result("FACTOR","Authenticator unavailable. Keep your existing entry and report this label.");
 if(code==="mfa_totp_verify_not_enabled")return result("DISABLED","TOTP verification is disabled. Check provider settings.");
 if(stage==="verify" && code==="mfa_verification_failed")return result("CODE","Authenticator code rejected. Check automatic device time and use one fresh code once.");
 if(code==="mfa_verification_rejected")return result("REJECTED","Provider rejected verification. Stop and report this label.");
 if(status===401 || ["session_not_found","session_expired","bad_jwt","refresh_token_not_found"].includes(code??""))return result("SESSION","Session unavailable. Sign out and sign in again.");
 if(status>=500)return result("SERVICE","Authentication service unavailable. Pause verification.");
 if(e?.status===0 || ["AuthRetryableFetchError","AbortError","TimeoutError"].includes(e?.name??""))return result("NETWORK","Could not reach authentication service. Stop and check connectivity.");
 return result("UNKNOWN","Verification incomplete. Keep your authenticator and report this label.");
}
export async function checkTotp(mfa:SupabaseClient["auth"]["mfa"],factorId:string,code:string){
 let stage:Stage="challenge";
 try{
  const challenge=await mfa.challenge({factorId});
  if(challenge.error || !challenge.data?.id)return mfaFailure(stage,challenge.error);
  stage="verify";
  const attempt=await mfa.verify({factorId,challengeId:challenge.data.id,code});
  if(attempt.error || !attempt.data)return mfaFailure(stage,attempt.error);
  return null;
 }catch(error){return mfaFailure(stage,error)}
}
