"use client";
import {useEffect,useRef,useState} from "react";
import {compress} from "./compress";
import type {Row,Section} from "../../lib/studio-fields";

export default function MediaPanel({section,row,disabled,lock,reload,reorder}:{
 reorder:(ids:string[])=>Promise<void>;section:Section;row?:Row;disabled:boolean;lock:(value:boolean)=>void;reload:()=>Promise<void>
}){
 const [file,select]=useState<File>();
 const certificate=section==="certificate",pdf=section==="resume"||(certificate&&file?.type==="application/pdf"),project=section==="project";
 const [slot,setSlot]=useState(section==="resume"?"resume":certificate?"certificate":project?"cover":"portrait");
 const [caption,setCaption]=useState("");

 const [progress,setProgress]=useState<number>();
 const [message,setMessage]=useState("");
 const [preview,setPreview]=useState("");
 const request=useRef<XMLHttpRequest|null>(null);
 const key=useRef("");
 useEffect(()=>()=>{if(preview)URL.revokeObjectURL(preview)},[preview]);
 const limit=pdf?10000000:5000000;
 const formats=certificate?"application/pdf,image/jpeg,image/png,image/webp":pdf?"application/pdf":"image/jpeg,image/png,image/webp";
 async function view(id:string){
  lock(true);setMessage("Checking private file…");
  try{
   const response=await fetch("/admin/media/",{method:"POST",headers:{"x-asset":id},signal:AbortSignal.timeout(30000),redirect:"error"});
   if(!response.ok)throw Error();
   const blob=await response.blob();
   if(!formats.split(",").includes(blob.type))throw Error();
   const url=URL.createObjectURL(blob);
   if(blob.type==="application/pdf"){
    const link=document.createElement("a");link.href=url;link.download=certificate?"certificate.pdf":"resume.pdf";link.click();
    setTimeout(()=>URL.revokeObjectURL(url),30000);
   }else setPreview(url);
   setMessage("");
  }catch{setMessage("Private file unavailable. Refresh and check your session.")}
  finally{lock(false)}
 }
 async function send(){
  if(!row?.draft_id||disabled||!file||request.current)return;
  if(file.size<1||file.size>limit||!formats.split(",").includes(file.type)){
   setMessage(pdf?"Choose a PDF up to 10 MB.":"Choose a JPEG, PNG or WebP up to 5 MB.");return;
  }
  if(project&&!caption.trim()){setMessage("Add alt text for this image.");return}
  lock(true);setMessage("Preparing file…");
  let payload:Blob;
  try{payload=await compress(file,slot)}catch{lock(false);setMessage("Image preparation failed. Check file type and dimensions.");return}
  const xhr=new XMLHttpRequest();
  xhr.open("POST","/admin/media/");xhr.timeout=60000;
  key.current ||= crypto.randomUUID();
  for(const [name,value] of Object.entries({"x-slot":certificate&&pdf?"certificate_pdf":slot,"x-item":row.id,"x-version":row.updated_at,"x-request-id":key.current,"x-caption":encodeURIComponent(caption.trim()),"Content-Type":payload.type}))xhr.setRequestHeader(name,value);
  function finish(text:string){request.current=null;setProgress(undefined);setMessage(text);lock(false)}
  xhr.upload.onprogress=e=>{if(e.lengthComputable)setProgress(Math.round(100*e.loaded/e.total))};
  xhr.upload.onload=()=>setMessage("Validating and saving privately…");
  xhr.onerror=xhr.ontimeout=xhr.onabort=()=>finish("Transfer interrupted. Refresh to check the draft before retrying.");
  xhr.responseType="json";
  xhr.onload=async()=>{
   if(xhr.status!==200||xhr.response?.saved!==true){
    finish(xhr.response?.error??"Upload unavailable. Refresh before retrying.");return;
   }
   request.current=null;setProgress(undefined);select(undefined);setMessage("Private draft saved. Refresh if the new revision is missing.");
   await reload();
  };
  request.current=xhr;lock(true);setProgress(0);setMessage("Uploading…");xhr.send(payload);
 }
 const gallery=row?.assets?.filter(a=>!a.cover)??[];
 function move(index:number,direction:number){
  const ids=gallery.map(a=>a.id);
  const [id]=ids.splice(index,1);ids.splice(index+direction,0,id);void reorder(ids);
 }
 return <section className="files"><h3>{certificate?"Certificate evidence":pdf?"Résumé PDF":project?"Project images":"Profile photo"}</h3>
 <p>{certificate?"PDF up to 10 MB or still image up to 5 MB":pdf?"Static PDF · 10 MB maximum":"JPEG, PNG or WebP · 5 MB maximum"} · Private until publication</p>
 {row?.assets?.map(a=><button key={a.id} disabled={disabled} type="button" onClick={()=>view(a.id)}>
 {a.mime==="application/pdf"?"Download": "Preview"} {project?(a.cover?"cover":"gallery image"):slot} · {Math.ceil(a.bytes/1000)} KB {a.alt&&" · "+a.alt}</button>)}
 {project&&row?.draft_id&&!row.archived_at&&gallery.length>1&&<fieldset disabled={disabled}><legend>Gallery order · saves a draft</legend>
 {gallery.map((a,i)=><div key={a.id}>{i+1}. {a.alt} <button type="button" disabled={i===0} aria-label={"Move gallery image "+(i+1)+" up"} onClick={()=>move(i,-1)}>↑</button> <button type="button" disabled={i===gallery.length-1} aria-label={"Move gallery image "+(i+1)+" down"} onClick={()=>move(i,1)}>↓</button></div>)}</fieldset>}
 {/* eslint-disable-next-line @next/next/no-img-element -- Local object URL from an authenticated, verified file. */}
 {preview&&<img src={preview} alt="Private file preview"/>}
 {!row?.draft_id||row.archived_at?<p>Save an active draft first to attach a file.</p>:
 <fieldset disabled={disabled}>
 {project&&<><label>Placement<select value={slot} onChange={e=>{setSlot(e.target.value);key.current=""}}><option value="cover">Cover</option><option value="gallery">Gallery · append</option></select></label>
 <label>Image alt text<input maxLength={240} value={caption} onChange={e=>{setCaption(e.target.value);key.current=""}}/></label></>}
 <label>Choose file<input type="file" accept={formats} onChange={e=>{select(e.target.files?.[0]);key.current="";setMessage("")}}/></label>
 <button type="button" disabled={!file} onClick={send}>Upload to draft</button>
 </fieldset>}
 {progress!==undefined&&<><progress aria-label="Transfer" max={100} value={progress}/><button type="button" onClick={()=>request.current?.abort()}>Cancel transfer</button></>}
 <p role="status">{message}</p></section>
}
