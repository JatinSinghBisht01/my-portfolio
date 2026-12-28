import sharp from "sharp";
import {PDFDocument,PDFDict} from "pdf-lib";
import {createHash} from "node:crypto";
import type {SupabaseClient} from "@supabase/supabase-js";

export const hash=(bytes:Buffer)=>createHash("sha256").update(bytes).digest("hex");
export class MediaError extends Error {}
export async function prepare(input:Buffer,mime:string,slot:string){
 const pdf=slot==="resume"||slot==="certificate_pdf";
 if(!["resume","portrait","cover","gallery","certificate","certificate_pdf"].includes(slot)||!input.length||input.length>(pdf?10000000:5000000))throw new MediaError("Check the file size and destination.");
 if(pdf){
  const raw=input.toString("latin1");
  if(mime!=="application/pdf"||!/^%PDF-(1\.[0-7]|2\.0)[\r\n]/.test(raw)||! /startxref\s+\d+\s+%%EOF\s*$/.test(raw))throw new MediaError("Choose a valid PDF.");
  try{
   const doc=await PDFDocument.load(input,{throwOnInvalidObject:true,updateMetadata:false});
   if(doc.isEncrypted||doc.getPageCount()<1||doc.getPageCount()>100)throw Error();
   const unsafe=/\/(JavaScript|JS|OpenAction|AA|Launch|EmbeddedFiles?|RichMedia|XFA)\b/;
   for(const [,object] of doc.context.enumerateIndirectObjects()){
    if(object instanceof PDFDict && unsafe.test(object.toString()))throw Error();
   }
  }catch{throw new MediaError("Use an unencrypted, static PDF of 1–100 pages.")}
  return {bytes:input,mime};
 }
 try{
  const format=mime==="image/jpeg"?"jpeg":mime==="image/png"?"png":mime==="image/webp"?"webp":null;
  if(!format||!(format==="jpeg"?input.subarray(0,3).toString("hex")==="ffd8ff":format==="png"?input.subarray(0,8).toString("hex")==="89504e470d0a1a0a":input.toString("ascii",0,4)==="RIFF"&&input.toString("ascii",8,12)==="WEBP"))throw Error();
  const image=sharp(input,{limitInputPixels:24000000,failOn:"warning"});
  const info=await image.metadata();
  if(info.format!==format||info.width>8192||info.height>8192||(info.pages??1)>1)throw Error();
  const bound=slot==="portrait"?1200:2048;
  const bytes=await image.rotate().resize(bound,bound,{fit:"inside",withoutEnlargement:true}).webp({quality:83}).toBuffer();
  if(bytes.length>5000000)throw Error();
  return {bytes,mime:"image/webp"};
 }catch{throw new MediaError("Choose a still JPEG, PNG or WebP up to 24 MP and 8192 px per side.")}
}
export async function upload(client:SupabaseClient,owner:string,meta:{item_id:string;expected:string;purpose:string;caption_text:string;request_key:string},file:{bytes:Buffer;mime:string}){
 const digest=hash(file.bytes);
 const ticket=await client.rpc("studio_stage",{...meta,mime_type:file.mime,file_bytes:file.bytes.length,digest_hex:digest});
 if(ticket.error?.code==="PGRST202")throw new MediaError("Upload setup requires migration 008.");
 if(ticket.error||!ticket.data?.key?.startsWith("private/"+owner+"/"))throw new MediaError("Refresh and save a current draft before uploading.");
 const {key,id}=ticket.data;
 const bucket=client.storage.from("portfolio-private");
 const sent=await bucket.upload(key,file.bytes,{contentType:file.mime,cacheControl:"0",upsert:false});
 // A retry after an interrupted response can find the immutable object already present.
 if(sent.error && String(sent.error.statusCode)!=="409" && sent.error.name!=="Duplicate")throw new MediaError("Storage did not confirm the upload. Refresh before retrying.");
 const read=await bucket.download(key);
 if(read.error||!read.data||hash(Buffer.from(await read.data.arrayBuffer()))!==digest)throw new MediaError("Stored bytes could not be verified. The file remains unattached.");
 const attached=await client.rpc("studio_attach",{asset:id});
 if(attached.error||!attached.data)throw new MediaError("Attachment unconfirmed. Refresh before retrying. Published content is unchanged.");
}
