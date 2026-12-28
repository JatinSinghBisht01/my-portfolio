"use client";
import {useState,useEffect} from "react";
import {sampleAllowed,sampleCheck} from "./sample-check";
import SafetyPanel from "./safety-panel";
import MediaPanel from "./media-panel";
import Image from "next/image";
import {content} from "./content";
import {sections,fields,required,dates,paragraphs,label,categories,icons,iconFile,skillName,type Row,type Section,type Data} from "../../lib/studio-fields";

const keys=Object.keys(sections) as Section[];
function text(data:Data,key:string){
 const v=data[key];return Array.isArray(v)?v.join("\n"):String(v??"");
}
function title(r:Row){return text(r.data,fields[r.kind][0])}
function SkillIcon({name}:{name:string}){
 const src=iconFile(name);
 return src?<Image src={src} width={22} height={22} alt="" unoptimized/>:<span aria-hidden="true">◇</span>;
}
export default function Editor(){
 const [section,select]=useState<Section>("profile");
 const [rows,setRows]=useState<Row[]>([]);
 const [row,pick]=useState<Row>();
 const [data,setData]=useState<Data>({});
 const [rank,setRank]=useState("0");
 const [message,say]=useState("Loading workspace…");
 const [connected,connect]=useState(false);
 const [busy,wait]=useState(true);
 const [dirty,edit]=useState(false);
 function open(k:Section,r?:Row){
  select(k);pick(r);setRank(String(r?.display_order??0));
  setData(Object.fromEntries(fields[k].map(f=>[f,f==="skills"?(r?.skill_ids??[]):["is_current","featured"].includes(f)?Boolean(r?.data[f]):text(r?.data??{},f)])));
  edit(false);
 }
 useEffect(()=>{
  let active=true;
  content("list","profile",null,null,{}).then(result=>{
   if(!active)return;const items=result.rows??[];
   connect(Boolean(result.rows));setRows(items);open("profile",items.find(r=>r.kind==="profile"));say(result.error??"Ready");
  }).catch(()=>{if(active)say("Workspace unavailable. Reload to retry.")}).finally(()=>{if(active)wait(false)});
  return ()=>{active=false};
 },[]);
 function choose(k:Section,r?:Row){
  if(dirty&&!confirm("Discard unsaved changes?"))return;
  open(k,r);say("");
 }
 function update(f:string,v:string|boolean|string[]){setData({...data,[f]:v});edit(true);say("Unsaved changes")}
 async function run(op:string,order?:string[]){
  if(busy&&op!=="list")return;
  if(op==="rollback"&&!confirm("Restore the previous published files into a private draft? Current text stays unchanged."))return;
  if(op==="publish"&&!confirm(row?.is_visible?"Publish this revision to the public API?":"Publish this revision? It stays hidden until you choose Show."))return;
  if(op==="show"&&row?.published_id&&!confirm("Make the published revision visible in the public API?"))return;
  if(op==="restore"&&row?.published_id&&row.is_visible&&!confirm("Restore this entry to the public API?"))return;
  wait(true);say("Working…");
  try{
   const draft={...data};
   if(row&&!row.skill_ids&&Array.isArray(draft.skills)&&!draft.skills.length)delete draft.skills;
   const result=await content(op,section,row?.id??null,row?.updated_at??null,op==="gallery"?{order:order??[]}:op==="order"?{position:rank}:op==="save"?draft:{});
   if(!result.rows){if(op==="list")connect(false);say(result.error??"Unable to save.");return}
   connect(true);setRows(result.rows);
   const selected=result.savedId??row?.id;
   const next=result.rows.find(r=>selected?r.id===selected:r.kind===section);
   open(section,next);say(op==="check"?"Checks passed · temporary records rolled back":op==="rollback"?"Previous files restored to draft":op==="gallery"?"Gallery order saved to draft":op==="save"?"Draft saved":op==="publish"?"Revision published":"Workspace updated");
  }catch{say("Connection interrupted. Refresh before trying again.")}
  finally{wait(false)}
 }
 async function checkFiles(){
  if(!row||busy||dirty||!sampleAllowed(row)||!confirm("Upload private samples A and B to this TEST draft? The draft will retain B. Stored samples remain private. Nothing will be published."))return;
  wait(true);say("Checking private uploads…");
  let passed=false;
  try{
   await sampleCheck(row,async()=> (await content("list",section,null,null,{})).rows?.find(r=>r.id===row.id));
   passed=true;
  }catch{passed=false}
  await run("list");
  say(passed?"Upload check passed · B verified · still private":"Upload check incomplete. Review the draft before trying again.");
 }
 const items=rows.filter(r=>r.kind===section);
 const form=fields[section];
 const name=section==="skill"?skillName(text(data,"name")):text(data,form[0]);
 const selected=Array.isArray(data.skills)?data.skills:[];
 const choices=rows.filter(r=>r.kind==="skill"&&(!r.archived_at||selected.includes(r.id)));
 const icon=text(data,"override_icon")||(name==="React Native"?"React":icons.includes(name)?name:"Generic");
 const archived=Boolean(row?.archived_at);
 return <div className="studio">
 <div className="scope"><strong>Supabase · {connected?"Connected":busy?"Connecting…":"Unavailable"}</strong> · New drafts are private. Visible published content is available through the public API.</div>
 <p role="status" aria-live="polite">{message}</p>
 {!connected&&<button disabled={busy} onClick={()=>run("list")}>Refresh connection</button>}
 {connected&&<>
 <div className="workbench">
 <aside><h3>Content</h3><nav>{keys.map(k=><button key={k} disabled={busy} aria-pressed={section===k} onClick={()=>choose(k,rows.find(r=>r.kind===k))}>{sections[k]}</button>)}</nav>
 <button disabled={busy} onClick={()=>{if(!dirty||confirm("Discard unsaved changes and reload?"))run("list")}}>Refresh list</button>
 <button disabled={busy||dirty} onClick={()=>run("check")}>Run database check</button>
 <p className="text-sm">Uses temporary records and rolls them back.</p><SafetyPanel disabled={busy||dirty}/></aside>
 <section><div className="bar"><h2>{sections[section]}</h2>
 {(!items.length||!["profile","resume"].includes(section))&&<button disabled={busy} onClick={()=>choose(section)}>+ New</button>}</div>
 <div className="records">{items.map(r=><button key={r.id} disabled={busy} aria-pressed={row?.id===r.id} onClick={()=>choose(section,r)}>{title(r)} · {r.archived_at?"Archived":r.draft_id?"Draft":"Published"}{!r.is_visible?" · Hidden":""}</button>)}</div>
 <form onSubmit={e=>{e.preventDefault();run("save")}}>
 <fieldset disabled={busy||archived}>
 {form.map(f=>{
 if(f==="skills")return <fieldset className="skillPicker" key={f}><legend>Related skills</legend>
 <small>Only visible, published skills appear publicly. Save skills first in Skills.</small>
 {categories.map(c=>{
 const group=choices.filter(r=>r.data.category===c);
 return group.length?<div key={c}><small>{c}</small>{group.map(r=><label key={r.id}>
 <input type="checkbox" checked={selected.includes(r.id)} onChange={e=>update("skills",e.target.checked?[...selected,r.id]:selected.filter(id=>id!==r.id))}/>
 <SkillIcon name={text(r.data,"override_icon")||text(r.data,"icon")}/>{title(r)}
 {r.archived_at?" · Archived, remove or restore":!r.is_visible||!r.published_id?" · Private":r.draft_id?" · Draft":""}
 </label>)}</div>:null;
 })}</fieldset>;
 const opts=f==="category"?categories:f==="override_icon"?icons:null;
 const common={required:required[section].includes(f),value:text(data,f),name:f,onChange:(e:{target:{value:string}})=>update(f,e.target.value)};
 return <label key={f}>{label(f)}{common.required?" *":""}
 {opts?<select {...common}><option value="">{f==="category"?"Select category":"Automatic"}</option>{opts.map(v=><option key={v}>{v}</option>)}</select>:
 ["featured","is_current"].includes(f)?<input type="checkbox" checked={data[f]===true} onChange={e=>update(f,e.target.checked)}/>:
 paragraphs.includes(f)?<textarea {...common} rows={3}/>:<input {...common} list={section==="skill"&&f==="name"?"catalogue":undefined} type={dates.includes(f)?"date":["demo","repo","verify"].includes(f)?"url":"text"}/>}</label>
 })}
 <datalist id="catalogue">{[...icons,"React Native"].map(i=><option key={i}>{i}</option>)}</datalist>
 <button className="primary" type="submit">Save draft</button>
 </fieldset></form>
 </section>
 <section><h3>Private preview</h3><article>
 <small>{row?"Revision "+row.revision:"New entry"}{dirty?" · Editing":""}</small>
 <h2>{name||sections[section]}</h2>
 {section==="skill"&&<p className="skillMark"><SkillIcon name={icon}/>Icon · {icon}</p>}
 {choices.filter(r=>selected.includes(r.id)).map(r=><p key={r.id} className="skillMark"><SkillIcon name={text(r.data,"override_icon")||text(r.data,"icon")}/>{title(r)}</p>)}
 {form.slice(1).filter(f=>f!=="skills"&&data[f]).map(f=><p key={f}><small>{label(f)}</small>{data[f]===true?"Yes":text(data,f)}</p>)}
 </article>
 {["resume","project","profile","certificate"].includes(section)&&<MediaPanel reorder={ids=>run("gallery",ids)} key={section+(row?.updated_at??"")} section={section} row={row} disabled={busy||dirty} lock={wait} reload={()=>run("list")}/>}
 {row&&sampleAllowed(row)&&!row.assets?.length&&<button type="button" disabled={busy||dirty} onClick={checkFiles}>Check sample replacements</button>}
 {row&&<fieldset disabled={busy||dirty} className="manage">
 <h3>Publication</h3>
 {!archived&&!row.draft_id&&row.rollback_until&&<button onClick={()=>run("rollback")}>Restore previous files to draft · until {new Date(row.rollback_until).toLocaleDateString()}</button>}
 {!archived&&row.is_visible&&!row.draft_id&&row.published_id&&row.assets?.map((a,i)=><p key={a.id}><a href={"/files/"+a.id+"/"} target="_blank" rel="noreferrer">Check published file {i+1} ↗</a></p>)}
 {row.published_id&&row.draft_id&&<p>The previous published revision stays in place until publication.</p>}
 {!archived&&<><button disabled={!row.draft_id||(section==="resume"&&!row.assets?.some(a=>a.mime==="application/pdf"))} onClick={()=>run("publish")}>Publish draft</button>
 <button onClick={()=>run(row.is_visible?"hide":"show")}>{row.is_visible?"Hide":"Show"}</button>
 <label>Display order · lowest first<input type="number" min="0" value={rank} onChange={e=>setRank(e.target.value)}/></label>
 <button onClick={()=>run("order")}>Save order</button></>}
 <button onClick={()=>run(archived?"restore":"archive")}>{archived?"Restore":"Archive"}</button>
 </fieldset>}
 </section></div></>}</div>
}
