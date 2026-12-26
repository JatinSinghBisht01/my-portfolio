// Presence and syntax only. This module never creates an auth session.
export function backend(env: Record<string,string|undefined>) {
 const {SUPABASE_URL:url,SUPABASE_PUBLISHABLE_KEY:key,PORTFOLIO_OWNER_UUID:id}=env;
 if(!url && !key && !id) return "Unconfigured";
 if(!/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(url??"") ||
    !/^sb_publishable_[\w-]+$/.test(key??"") ||
    !/^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i.test(id??"")) return "Invalid configuration";
 return "Configuration present · disconnected";
}
