import {settings} from "./config";
export function directConfig(){
 const env=settings(process.env);
 return !process.env.VERCEL && process.env.STUDIO_DIRECT_REVIEW==="enabled" && env?.url==="https://txfxuzmevqomjwracmof.supabase.co" ? env:null;
}
