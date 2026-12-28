import type {Row} from "../../lib/studio-fields";

export function sampleAllowed(row:Row){
 const field=(row.kind==="project"||row.kind==="certificate")?"title":row.kind==="resume"?"label":row.kind==="profile"?"name":null;
 return !!field&&row.data[field]==="TEST – uploads"&&row.is_visible===false&&!row.archived_at&&!row.published_id&&!!row.draft_id;
}

// Operates exclusively on the explicitly selected test draft through normal Studio requests.
export async function sampleCheck(initial:Row,refresh:()=>Promise<Row|undefined>){
 if(!sampleAllowed(initial)||initial.assets?.length)throw Error();
 const pdf=initial.kind==="resume"||initial.kind==="certificate",project=initial.kind==="project";
 const main=initial.kind==="certificate"?"certificate_pdf":pdf?"resume":project?"cover":"portrait";
 let row=initial;
 const checked=async(url:string,init:RequestInit)=>{
  const response=await fetch(url,{...init,cache:"no-store",redirect:"error",signal:AbortSignal.timeout(50000)});
  if(!response.ok)throw Error();
  return response;
 };
 async function read(id:string){
  const result=await checked("/admin/media/",{method:"POST",headers:{"x-asset":id}});
  return new Uint8Array(await result.arrayBuffer());
 }
 async function put(label:string,slot:string){
  const sample=await checked("/upload-samples/"+label+(pdf?".pdf":".png"),{});
  const bytes=await sample.blob();
  if(bytes.type!==(pdf?"application/pdf":"image/png"))throw Error();
  const response=await checked("/admin/media/",{method:"POST",body:bytes,headers:{
   "x-slot":slot,"x-item":row.id,"x-version":row.updated_at,"x-request-id":crypto.randomUUID(),
   "x-caption":"TEST "+label,"content-type":bytes.type
  }});
  if(!(await response.json()).saved)throw Error();
  const next=await refresh();
  if(!next||next.id!==row.id||!sampleAllowed(next)||next.revision!==row.revision+1)throw Error();
  row=next;
  const asset=next.assets?.find(a=>!project||a.cover===(slot==="cover"));
  if(!asset||asset.state!=="validated")throw Error();
  const result=await read(asset.id);
  if(!result.length||result.length!==asset.bytes)throw Error();
  return {id:asset.id,bytes:result};
 }
 const a=await put("A",main);
 const gallery=project?await put("A","gallery"):null;
 const b=await put("B",main);
 if(a.id===b.id||(a.bytes.length===b.bytes.length&&a.bytes.every((v,i)=>v===b.bytes[i])))throw Error();
 if(gallery&&(!row.assets?.some(x=>x.id===gallery.id)||!(await read(gallery.id)).length))throw Error();
}
