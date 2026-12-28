"use client";
import {useState} from "react";
import {safety,type Safety} from "./safety";
export default function SafetyPanel({disabled}:{disabled:boolean}){
 const [summary,set]=useState<Safety|null>(null);
 const [message,say]=useState("");
 const [busy,wait]=useState(false);
 async function check(id?:string){
  if(busy||disabled)return;
  if(id&&!confirm("Permanently remove this expired, unattached upload? Storage will check that it has no references again."))return;
  wait(true);say("Checking…");
  try{
   const result=await safety(id);
   set(result);say(result?id?"Removal confirmed.":"Metadata checked.":"Check owner access and migration 009.");
  }catch{set(null);say("Unable to verify. Refresh before continuing.")}
  finally{wait(false)}
 }
 const percent=summary?100*summary.bytes/1e9:0;
 return <div className="fileSafety">
 <button disabled={busy||disabled} onClick={()=>check()}>Check file safety</button>
 <p role="status">{message}</p>
 {summary&&<>
 <p>{summary.private?"Private bucket":"Review bucket access"} · {summary.missing} missing or mismatched</p>
 <p>{(summary.bytes/1e6).toFixed(2)} MB / 1 GB · {percent>=85?"High usage":percent>=70?"Review usage":"Within budget"}</p>
 <p>{summary.orphans.length} expired, never attached</p>
 {summary.orphans.map(x=><details key={x.id}><summary>{new Date(x.expired).toLocaleDateString()} · {Math.ceil(x.bytes/1000)} KB · {x.id.slice(0,8)}</summary>
 <button disabled={busy||disabled} onClick={()=>check(x.id)}>Remove expired file</button></details>)}
 </>}
 </div>
}
