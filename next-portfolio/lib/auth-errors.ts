// Never include provider responses or submitted data in returned messages.
export function authFailure(error:{name?:string; status?:number; code?:string}|null, recovery=false) {
 if(error?.status===429) return {message:"Too many requests. Wait before trying again. [AUTH-LIMIT]"};
 if(error?.name==="AuthRetryableFetchError" || error?.status===0)
  return {message:"Cannot reach the authentication service. Try again shortly. [AUTH-NET]"};
 if(error?.code==="invalid_credentials" || error?.code==="email_not_confirmed" || error?.code==="otp_expired")
  return {message:recovery?"Recovery code rejected or expired. [AUTH-RECOVERY]":"Sign-in rejected. Check your portfolio email and password. [AUTH-LOGIN]"};
 return {message:"Authentication service could not complete this request. [AUTH-PROVIDER]"};
}
