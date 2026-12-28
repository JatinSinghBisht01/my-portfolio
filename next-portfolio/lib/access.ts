import type {SupabaseClient} from "@supabase/supabase-js";

export type Gate = "login"|"denied"|"enroll"|"challenge"|"owner"|"support"|"rpc"|"jwt"|"factor";
export function sameOrigin(actual:string|null, expected:string) {
  return !!actual && actual===expected;
}
// All authorization inputs come from the verified JWT and live Auth response.
// A matching session in PostgreSQL also guards the final owner gate.
export async function access(client:SupabaseClient, owner:string, onTotp?:(id:string)=>void):Promise<Gate> {
 try {
  const check=await client.auth.getClaims();
  const jwt=check.data?.claims;
  if(check.error || !jwt) return "login";
  if( !jwt.session_id || !Number.isFinite(jwt.exp) || jwt.exp<=Date.now()/1000) return "login";
  if(jwt.sub!==owner || jwt.role!=="authenticated" || jwt.is_anonymous) return "denied";
  const {data,error}=await client.auth.getUser();
  const user=data.user;
  if(error || !user) return "jwt";
  if(user.id!==owner || user.is_anonymous) return "denied";
  const identity=await client.rpc("portfolio_owner_identity");
  if(identity.error) return "rpc";
  if(identity.data!==true) return "denied";
  const verified=(user.factors??[]).filter(f=>f.status==="verified");
  const totp=verified.find(f=>f.factor_type==="totp");
  if(totp){
   onTotp?.(totp.id);
   if(jwt.aal!=="aal2") return "challenge";
   const grant=await client.rpc("portfolio_owner_ready");
   if(grant.error) return "factor";
   return grant.data===true ? "owner":"denied";
  }
  if(verified.length || jwt.aal!=="aal1" || !jwt.amr?.some(a=>typeof a!=="string" && a.method==="password")) return "support";
  return "enroll";
 } catch {return "denied"}
}
