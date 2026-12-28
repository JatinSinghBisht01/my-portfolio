export function settings(env: Record<string,string|undefined>) {
 if(env.VERCEL && env.VERCEL_ENV!=="preview") return null;
 const {SUPABASE_URL:url,SUPABASE_PUBLISHABLE_KEY:key,PORTFOLIO_OWNER_UUID:id,PORTFOLIO_ORIGIN:origin}=env;
 if(!url || !key || !id || !origin ||
    !/^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(url) ||
    !/^sb_publishable_[\w-]+$/.test(key) ||
    !/^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i.test(id) ||
    !/^https:\/\/[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(origin)) return null;
 return {url,key,id,origin};
}
